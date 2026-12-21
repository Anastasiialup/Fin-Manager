import { addMonths, dayOfMonth, daysInMonth, monthKey, type ISODate, type MonthKey } from '../../../shared/dates';
import type { Minor } from '../../../shared/money';

/*
 * Чисті функції аналітики (без БД і мережі) — їх легко покривати unit-тестами.
 * Усі суми — у мінорних одиницях базової валюти користувача.
 */

export type MonthPoint = { month: MonthKey; income: Minor; expense: Minor; net: Minor };

export function fillSeries(
  rows: { month: MonthKey; type: 'income' | 'expense'; total: Minor }[],
  months: MonthKey[],
): MonthPoint[] {
  const map = new Map<MonthKey, MonthPoint>(months.map((m) => [m, { month: m, income: 0, expense: 0, net: 0 }]));
  for (const row of rows) {
    const point = map.get(row.month);
    if (point) point[row.type] += row.total;
  }
  return months.map((m) => {
    const p = map.get(m)!;
    return { ...p, net: p.income - p.expense };
  });
}

/** Відносна зміна у відсотках; null, якщо порівнювати немає з чим. */
export function pctChange(current: Minor, previous: Minor): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Норма заощаджень = (доходи − витрати) / доходи. */
export function savingsRate(income: Minor, expense: Minor): number | null {
  if (income <= 0) return null;
  return Math.round(((income - expense) / income) * 1000) / 10;
}

export function average(values: Minor[]): Minor {
  if (!values.length) return 0;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

export type Forecast = {
  projected: Minor;
  method: 'pace' | 'history' | 'blend';
  daysElapsed: number;
  daysTotal: number;
};

/**
 * Прогноз витрат на кінець місяця.
 * На початку місяця даних мало, тому темп поточного місяця змішується із середнім
 * за попередні місяці; вага поточного темпу лінійно зростає з кожним днем.
 */
export function forecastMonthExpense(spentSoFar: Minor, today: ISODate, historyAvg: Minor): Forecast {
  const daysTotal = daysInMonth(today);
  const daysElapsed = dayOfMonth(today);
  const pace = (spentSoFar / daysElapsed) * daysTotal;

  if (historyAvg <= 0) {
    return { projected: Math.round(pace), method: 'pace', daysElapsed, daysTotal };
  }
  const weight = daysElapsed / daysTotal;
  const historyRest = (historyAvg / daysTotal) * (daysTotal - daysElapsed);
  const blended = weight * pace + (1 - weight) * (spentSoFar + historyRest);
  return {
    projected: Math.max(spentSoFar, Math.round(blended)),
    method: daysElapsed === daysTotal ? 'pace' : 'blend',
    daysElapsed,
    daysTotal,
  };
}

export type BudgetStatus = 'ok' | 'warning' | 'over';

export function budgetStatus(limit: Minor, spent: Minor, today: ISODate) {
  const daysTotal = daysInMonth(today);
  const projected = Math.round((spent / dayOfMonth(today)) * daysTotal);
  const pct = limit > 0 ? spent / limit : 0;
  let status: BudgetStatus = 'ok';
  if (spent > limit) status = 'over';
  else if (pct >= 0.8 || projected > limit) status = 'warning';
  return { pct, projected, remaining: limit - spent, status };
}

export type CategoryTotal = { categoryId: number | null; name: string; color: string; total: Minor };

export type Anomaly = CategoryTotal & { average: Minor; ratio: number };

/**
 * Категорії, де витрати поточного місяця помітно вищі за середнє попередніх місяців.
 * Відсіюємо дрібниці: різниця має бути не менше 5% місячних витрат.
 */
export function detectAnomalies(
  current: CategoryTotal[],
  historyAvg: Map<number | null, Minor>,
  monthExpense: Minor,
  { ratio = 1.5, minShare = 0.05 } = {},
): Anomaly[] {
  return current
    .map((c) => {
      const avg = historyAvg.get(c.categoryId) ?? 0;
      return { ...c, average: avg, ratio: avg > 0 ? c.total / avg : Infinity };
    })
    .filter((c) => c.average > 0 && c.ratio >= ratio && c.total - c.average >= monthExpense * minShare)
    .sort((a, b) => (b.total - b.average) - (a.total - a.average));
}

/** Через скільки місяців (і в якому місяці) буде досягнуто ціль за поточного темпу заощаджень. */
export function goalEta(remaining: Minor, avgMonthlySavings: Minor, today: ISODate): { months: number; month: MonthKey } | null {
  if (remaining <= 0) return { months: 0, month: monthKey(today) };
  if (avgMonthlySavings <= 0) return null;
  const months = Math.ceil(remaining / avgMonthlySavings);
  if (months > 600) return null;
  return { months, month: monthKey(addMonths(today, months)) };
}

export type Insight = {
  tone: 'positive' | 'warning' | 'neutral';
  title: string;
  text: string;
};

export type CashflowPoint = { month: MonthKey; income: Minor; expense: Minor; net: Minor; balance: Minor };

/**
 * Прогноз руху коштів на наступні місяці.
 * Базовий рівень — середні нерегулярні доходи й витрати за останні повні місяці,
 * до нього додаються відомі регулярні платежі (зарплата, оренда, підписки) кожного місяця.
 */
export function forecastCashflow(params: {
  startBalance: Minor;
  baseline: { income: Minor; expense: Minor };
  recurring: Map<MonthKey, { income: Minor; expense: Minor }>;
  months: MonthKey[];
}): CashflowPoint[] {
  let balance = params.startBalance;
  return params.months.map((month) => {
    const rec = params.recurring.get(month) ?? { income: 0, expense: 0 };
    const income = params.baseline.income + rec.income;
    const expense = params.baseline.expense + rec.expense;
    const net = income - expense;
    balance += net;
    return { month, income, expense, net, balance };
  });
}
