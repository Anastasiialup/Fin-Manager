import type { CategoryTotal, MonthPoint } from '../analytics/analytics.calc';

/** Дані звіту — однакові для будь-якого формату виводу. */
export type Report = {
  title: string;
  owner: string;
  period: { from: string; to: string };
  baseCurrency: string;
  generatedAt: string;
  summary?: { income: number; expense: number; net: number; savingsRate: number | null; transactions: number };
  accounts?: { name: string; type: string; currency: string; balance: string }[];
  expenseByCategory?: CategoryTotal[];
  incomeByCategory?: CategoryTotal[];
  monthly?: MonthPoint[];
  topExpenses?: { occurredOn: string; description: string; category: string; amount: number }[];
};

export type ReportSection = 'summary' | 'accounts' | 'categories' | 'monthly' | 'top';
