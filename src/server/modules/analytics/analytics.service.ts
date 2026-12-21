import {
  and, desc, eq, gte, lt, ne, sql,
} from 'drizzle-orm';
import type { Db } from '../../../../database/drizzle';
import { categories, financialRecords, users } from '../../../../database/schema';
import { addMonths, monthLabel, monthRange, monthStart, type ISODate, type MonthKey } from '../../../shared/dates';
import { formatMoney, toMinor, type Minor } from '../../../shared/money';
import { notFound } from '../../http/errors';
import type { AccountDto, AccountsService } from '../accounts/accounts.service';
import type { BudgetsService } from '../budgets/budgets.service';
import type { GoalsService } from '../goals/goals.service';
import type { RatesService } from '../rates/rates.service';
import type { RecurringService } from '../recurring/recurring.service';
import {
  average, budgetStatus, detectAnomalies, fillSeries, forecastCashflow, forecastMonthExpense, goalEta,
  pctChange, savingsRate, type Anomaly, type BudgetStatus, type CashflowPoint, type CategoryTotal, type Forecast,
  type Insight, type MonthPoint,
} from './analytics.calc';

export type DashboardData = {
  baseCurrency: string;
  month: MonthKey;
  balance: Minor;
  available: Minor;
  savingsTotal: Minor;
  accounts: AccountDto[];
  cashflow: CashflowPoint[];
  current: { income: Minor; expense: Minor; net: Minor; savingsRate: number | null };
  changes: { income: number | null; expense: number | null };
  forecast: Forecast & { historyAvg: Minor };
  series: MonthPoint[];
  breakdown: CategoryTotal[];
  budgets: {
    id: number; categoryName: string; categoryColor: string; limit: Minor; spent: Minor;
    pct: number; projected: Minor; status: BudgetStatus;
  }[];
  goals: {
    id: number; name: string; currency: string; price: string; saved: string; progress: number;
    eta: { months: number; month: MonthKey } | null;
  }[];
  anomalies: Anomaly[];
  insights: Insight[];
  recent: { id: number; occurredOn: string; description: string | null; type: 'income' | 'expense';
    amount: string; currency: string; categoryName: string | null; categoryColor: string | null; }[];
};

export type YearReport = {
  baseCurrency: string;
  year: number;
  series: MonthPoint[];
  totals: { income: Minor; expense: Minor; net: Minor; savingsRate: number | null; avgMonthlyExpense: Minor };
  expenseByCategory: CategoryTotal[];
  incomeByCategory: CategoryTotal[];
  availableYears: number[];
};

export function createAnalyticsService(
  db: Db,
  deps: {
    budgets: BudgetsService; goals: GoalsService; rates: RatesService;
    accounts: AccountsService; recurring: RecurringService;
  },
) {
  async function baseCurrencyOf(userId: number) {
    const [u] = await db.select({ baseCurrency: users.baseCurrency }).from(users).where(eq(users.id, userId));
    if (!u) throw notFound('Користувача');
    return u.baseCurrency;
  }

  async function monthlyTotals(
    userId: number,
    from: ISODate,
    to: ISODate,
    opts: { excludeSource?: string; excludeDescriptions?: string[] } = {},
  ) {
    const excluded = (opts.excludeDescriptions ?? []).map((d) => d.toLowerCase());
    const month = sql<string>`to_char(${financialRecords.occurredOn}, 'YYYY-MM')`;
    const rows = await db.select({
      month,
      type: financialRecords.type,
      total: sql<string>`sum(${financialRecords.amountBase})`,
    }).from(financialRecords)
      .where(and(
        eq(financialRecords.userId, userId),
        gte(financialRecords.occurredOn, from),
        lt(financialRecords.occurredOn, to),
        opts.excludeSource ? ne(financialRecords.source, opts.excludeSource) : undefined,
        excluded.length
          ? sql`lower(coalesce(${financialRecords.description}, '')) not in (${sql.join(excluded.map((d) => sql`${d}`), sql`, `)})`
          : undefined,
      ))
      .groupBy(month, financialRecords.type);
    return rows.map((r) => ({ month: r.month, type: r.type, total: toMinor(String(r.total)) }));
  }

  async function byCategory(
    userId: number, from: ISODate, to: ISODate, type: 'income' | 'expense',
  ): Promise<CategoryTotal[]> {
    const rows = await db.select({
      categoryId: financialRecords.categoryId,
      name: sql<string>`coalesce(${categories.name}, 'Без категорії')`,
      color: sql<string>`coalesce(${categories.color}, '#9ca3af')`,
      total: sql<string>`sum(${financialRecords.amountBase})`,
    }).from(financialRecords)
      .leftJoin(categories, eq(categories.id, financialRecords.categoryId))
      .where(and(
        eq(financialRecords.userId, userId),
        eq(financialRecords.type, type),
        gte(financialRecords.occurredOn, from),
        lt(financialRecords.occurredOn, to),
      ))
      .groupBy(financialRecords.categoryId, categories.name, categories.color)
      .orderBy(desc(sql`sum(${financialRecords.amountBase})`));
    return rows.map((r) => ({ ...r, total: toMinor(String(r.total)) }));
  }

  return {
    monthlyTotals,
    byCategory,

    async dashboard(userId: number, today: ISODate): Promise<DashboardData> {
      const base = await baseCurrencyOf(userId);
      const cm = monthStart(today);
      const next = addMonths(cm, 1);
      const seriesFrom = addMonths(cm, -11);
      const historyFrom = addMonths(cm, -3);

      const [seriesRows, breakdown, historyByCat, totals, budgetRows, goalList, recent, nonRecurring] = await Promise.all([
        monthlyTotals(userId, seriesFrom, next),
        byCategory(userId, cm, next, 'expense'),
        byCategory(userId, historyFrom, cm, 'expense'),
        deps.accounts.totals(userId, base),
        deps.budgets.listWithSpending(userId, today),
        deps.goals.list(userId),
        db.select({
          id: financialRecords.id,
          occurredOn: financialRecords.occurredOn,
          description: financialRecords.description,
          type: financialRecords.type,
          amount: financialRecords.amount,
          currency: financialRecords.currency,
          categoryName: categories.name,
          categoryColor: categories.color,
        }).from(financialRecords)
          .leftJoin(categories, eq(categories.id, financialRecords.categoryId))
          .where(eq(financialRecords.userId, userId))
          .orderBy(desc(financialRecords.occurredOn), desc(financialRecords.id))
          .limit(6),
        deps.recurring.activeDescriptions(userId)
          .then((excludeDescriptions) => monthlyTotals(userId, historyFrom, cm, { excludeSource: 'recurring', excludeDescriptions })),
      ]);

      const series = fillSeries(seriesRows, monthRange(seriesFrom, 12));
      const current = series[series.length - 1];
      const previous = series[series.length - 2];
      const history = series.slice(-4, -1);
      const historyAvgExpense = average(history.filter((p) => p.income || p.expense).map((p) => p.expense));
      const avgNet = average(history.filter((p) => p.income || p.expense).map((p) => p.net));

      const forecast = forecastMonthExpense(current.expense, today, historyAvgExpense);

      const historyAvg = new Map(historyByCat.map((c) => [c.categoryId, Math.round(c.total / 3)]));
      const anomalies = detectAnomalies(breakdown, historyAvg, current.expense);

      const budgetsView = budgetRows.map((b) => ({
        id: b.id,
        categoryName: b.categoryName,
        categoryColor: b.categoryColor,
        limit: b.limit,
        spent: b.spent,
        ...budgetStatus(b.limit, b.spent, today),
      }));

      const goalsView = await Promise.all(goalList.filter((g) => g.status !== 'achieved').map(async (g) => {
        let eta = null;
        try {
          const remaining = toMinor(g.price) - toMinor(g.saved);
          const { amount } = await deps.rates.convert(remaining, g.currency, base);
          eta = goalEta(amount, avgNet, today);
        } catch {
          eta = null; // курси недоступні — показуємо ціль без прогнозу
        }
        return {
          id: g.id, name: g.name, currency: g.currency, price: g.price, saved: g.saved, progress: g.progress, eta,
        };
      }));

      const data: DashboardData = {
        baseCurrency: base,
        month: current.month,
        balance: totals.total,
        available: totals.available,
        savingsTotal: totals.savings,
        accounts: totals.accounts,
        cashflow: await this.cashflow(userId, today, base, totals.total, nonRecurring),
        current: { ...current, savingsRate: savingsRate(current.income, current.expense) },
        changes: {
          income: pctChange(current.income, previous.income),
          expense: pctChange(current.expense, previous.expense),
        },
        forecast: { ...forecast, historyAvg: historyAvgExpense },
        series,
        breakdown,
        budgets: budgetsView,
        goals: goalsView,
        anomalies,
        insights: [],
        recent: recent.map((r) => ({ ...r, amount: String(r.amount) })),
      };
      data.insights = buildInsights(data);
      return data;
    },

    /** Прогноз балансу на 6 місяців: середні нерегулярні суми + заплановані регулярні платежі. */
    async cashflow(
      userId: number,
      today: ISODate,
      base: string,
      startBalance: Minor,
      history?: { month: MonthKey; type: 'income' | 'expense'; total: Minor }[],
      months = 6,
    ): Promise<CashflowPoint[]> {
      const cm = monthStart(today);
      // історія без операцій, які вже заплановані регулярними платежами, — щоб не порахувати їх двічі
      const rows = history ?? await monthlyTotals(userId, addMonths(cm, -3), cm, {
        excludeSource: 'recurring', excludeDescriptions: await deps.recurring.activeDescriptions(userId),
      });
      const past = fillSeries(rows, monthRange(addMonths(cm, -3), 3)).filter((p) => p.income || p.expense);
      const baseline = { income: average(past.map((p) => p.income)), expense: average(past.map((p) => p.expense)) };
      const next = addMonths(cm, 1);
      const recurring = await deps.recurring.projectedByMonth(
        userId,
        next,
        months,
        async (amount, currency) => (await deps.rates.convert(amount, currency, base).catch(() => ({ amount: 0 }))).amount,
      );
      return forecastCashflow({ startBalance, baseline, recurring, months: monthRange(next, months) });
    },

    async yearReport(userId: number, year: number): Promise<YearReport> {
      const base = await baseCurrencyOf(userId);
      const from = `${year}-01-01`;
      const to = `${year + 1}-01-01`;
      const yearExpr = sql<number>`extract(year from ${financialRecords.occurredOn})::int`;
      const [rows, expenseByCategory, incomeByCategory, years] = await Promise.all([
        monthlyTotals(userId, from, to),
        byCategory(userId, from, to, 'expense'),
        byCategory(userId, from, to, 'income'),
        db.selectDistinct({ year: yearExpr }).from(financialRecords)
          .where(eq(financialRecords.userId, userId)).orderBy(desc(yearExpr)),
      ]);
      const series = fillSeries(rows, monthRange(from, 12));
      const income = series.reduce((a, p) => a + p.income, 0);
      const expense = series.reduce((a, p) => a + p.expense, 0);
      const activeMonths = series.filter((p) => p.income || p.expense).length;
      const available = new Set(years.map((y) => y.year));
      available.add(year);
      return {
        baseCurrency: base,
        year,
        series,
        totals: {
          income,
          expense,
          net: income - expense,
          savingsRate: savingsRate(income, expense),
          avgMonthlyExpense: activeMonths ? Math.round(expense / activeMonths) : 0,
        },
        expenseByCategory,
        incomeByCategory,
        availableYears: [...available].sort((a, b) => b - a),
      };
    },
  };
}

export type AnalyticsService = ReturnType<typeof createAnalyticsService>;

/** Текстові підказки на основі розрахованих показників. */
export function buildInsights(d: DashboardData): Insight[] {
  const out: Insight[] = [];
  const money = (m: Minor) => formatMoney(m, d.baseCurrency, { compact: true });

  if (d.current.expense > 0 && d.forecast.daysElapsed < d.forecast.daysTotal) {
    const over = d.forecast.historyAvg > 0 && d.forecast.projected > d.forecast.historyAvg * 1.1;
    out.push({
      tone: over ? 'warning' : 'neutral',
      title: 'Прогноз на кінець місяця',
      text: `За поточного темпу витрати складуть близько ${money(d.forecast.projected)}${
        d.forecast.historyAvg > 0 ? ` (середнє за 3 місяці — ${money(d.forecast.historyAvg)}).` : '.'}`,
    });
  }

  for (const b of d.budgets.filter((x) => x.status !== 'ok').slice(0, 2)) {
    out.push({
      tone: 'warning',
      title: `Бюджет «${b.categoryName}»`,
      text: b.status === 'over'
        ? `Перевищено на ${money(b.spent - b.limit)}.`
        : `Використано ${Math.round(b.pct * 100)}%, прогноз до кінця місяця — ${money(b.projected)} з ${money(b.limit)}.`,
    });
  }

  const top = d.anomalies[0];
  if (top) {
    out.push({
      tone: 'warning',
      title: `Незвично багато: «${top.name}»`,
      text: `${money(top.total)} цього місяця — у ${top.ratio.toFixed(1).replace('.', ',')} раза більше, ніж зазвичай (${money(top.average)}).`,
    });
  }

  if (d.current.savingsRate !== null) {
    const rate = d.current.savingsRate;
    out.push({
      tone: rate >= 20 ? 'positive' : rate < 0 ? 'warning' : 'neutral',
      title: 'Норма заощаджень',
      text: rate < 0
        ? `Цього місяця витрати перевищують доходи на ${money(-d.current.net)}.`
        : `Ви відкладаєте ${rate.toString().replace('.', ',')}% доходу${rate >= 20 ? ' — це чудовий показник.' : '. Орієнтир фінансистів — від 20%.'}`,
    });
  }

  const soon = d.goals.filter((g) => g.eta).sort((a, b) => a.eta!.months - b.eta!.months)[0];
  if (soon?.eta) {
    out.push({
      tone: 'positive',
      title: `Ціль «${soon.name}»`,
      text: soon.eta.months === 0
        ? 'Накопичено достатньо — можна позначати як досягнуту.'
        : `За нинішнього темпу заощаджень буде досягнута орієнтовно: ${monthLabel(soon.eta.month, 'full').toLowerCase()}.`,
    });
  }

  return out.slice(0, 4);
}
