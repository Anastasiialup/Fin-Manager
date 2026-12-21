import type { Report, ReportSection } from '@fin/shared/contracts';
import { monthKey, monthRange, monthStart } from '@fin/shared/dates';
import { badRequest } from '@fin/shared/errors';
import { toMinor } from '@fin/shared/money';
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import type { Db } from '../../../database/drizzle';
import { categories, financialRecords, users } from '../../../database/schema';
import type { AccountsService } from '../accounts/accounts.service';
import { fillSeries, savingsRate } from '../analytics/analytics.calc';
import type { AnalyticsService } from '../analytics/analytics.service';

/*
 * Патерн «Будівельник» (Builder): звіт збирається покроково —
 * період, потрібні розділи, назва — а запити до БД виконуються лише в build().
 * Той самий будівельник дає дані і для CSV, і для PDF.
 */
export class ReportBuilder {
  private from = '';

  private to = '';

  private title = 'Фінансовий звіт';

  private readonly sections = new Set<ReportSection>();

  constructor(
    private readonly db: Db,
    private readonly deps: { analytics: AnalyticsService; accounts: AccountsService },
  ) {}

  forPeriod(from: string, to: string): this {
    if (to < from) throw badRequest('Кінець періоду раніший за початок');
    this.from = from;
    this.to = to;
    return this;
  }

  titled(title: string): this {
    this.title = title;
    return this;
  }

  with(...sections: ReportSection[]): this {
    sections.forEach((s) => this.sections.add(s));
    return this;
  }

  async build(userId: number): Promise<Report> {
    if (!this.from) throw badRequest('Не задано період звіту');
    const [user] = await this.db.select({ username: users.username, base: users.baseCurrency })
      .from(users).where(eq(users.id, userId));
    const toExclusive = new Date(`${this.to}T00:00:00Z`);
    toExclusive.setUTCDate(toExclusive.getUTCDate() + 1);
    const end = toExclusive.toISOString().slice(0, 10);
    const report: Report = {
      title: this.title,
      owner: user.username,
      period: { from: this.from, to: this.to },
      baseCurrency: user.base,
      generatedAt: new Date().toISOString(),
    };
    const { analytics, accounts } = this.deps;

    if (this.sections.has('summary') || this.sections.has('monthly')) {
      const startMonth = monthStart(this.from);
      const count = Math.max(1, monthRange(startMonth, 400).indexOf(monthKey(this.to)) + 1);
      const series = fillSeries(await analytics.monthlyTotals(userId, this.from, end), monthRange(startMonth, Math.min(count, 120)));
      if (this.sections.has('monthly')) report.monthly = series;
      if (this.sections.has('summary')) {
        const income = series.reduce((a, p) => a + p.income, 0);
        const expense = series.reduce((a, p) => a + p.expense, 0);
        const [{ n }] = await this.db.select({ n: sql<number>`count(*)::int` }).from(financialRecords)
          .where(and(eq(financialRecords.userId, userId), gte(financialRecords.occurredOn, this.from), lte(financialRecords.occurredOn, this.to)));
        report.summary = {
          income, expense, net: income - expense, savingsRate: savingsRate(income, expense), transactions: n,
        };
      }
    }
    if (this.sections.has('categories')) {
      [report.expenseByCategory, report.incomeByCategory] = await Promise.all([
        analytics.byCategory(userId, this.from, end, 'expense'),
        analytics.byCategory(userId, this.from, end, 'income'),
      ]);
    }
    if (this.sections.has('accounts')) {
      report.accounts = (await accounts.list(userId)).map((a) => ({
        name: a.name, type: a.type, currency: a.currency, balance: a.balance,
      }));
    }
    if (this.sections.has('top')) {
      const rows = await this.db.select({
        occurredOn: financialRecords.occurredOn,
        description: financialRecords.description,
        category: categories.name,
        amount: financialRecords.amountBase,
      }).from(financialRecords)
        .leftJoin(categories, eq(categories.id, financialRecords.categoryId))
        .where(and(
          eq(financialRecords.userId, userId),
          eq(financialRecords.type, 'expense'),
          gte(financialRecords.occurredOn, this.from),
          lte(financialRecords.occurredOn, this.to),
        ))
        .orderBy(desc(financialRecords.amountBase))
        .limit(10);
      report.topExpenses = rows.map((r) => ({
        occurredOn: r.occurredOn,
        description: r.description ?? '',
        category: r.category ?? 'Без категорії',
        amount: toMinor(String(r.amount)),
      }));
    }
    return report;
  }
}
