/*
 * Контракти між сервісами: формати даних, якими обмінюються основний сервіс і сервіс інтеграцій.
 * Лише типи — жодної логіки, тож обидва сервіси і фронтенд можуть посилатися на них без залежності один від одного.
 */
import type { MonthKey } from './dates';
import type { Minor } from './money';

/** Рядок банківської виписки в єдиному форматі незалежно від банку. */
export type StatementRow = {
  externalId: string;
  occurredOn: string; // YYYY-MM-DD
  amount: Minor; // зі знаком: від'ємне — витрата
  currency: string;
  description: string;
  mcc?: number;
  bankCategory?: string;
};

export type MonobankAccount = {
  id: string;
  currency: string;
  balance: string;
  title: string;
};

export type MonthPoint = { month: MonthKey; income: Minor; expense: Minor; net: Minor };
export type CategoryTotal = { categoryId: number | null; name: string; color: string; total: Minor };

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
export const REPORT_SECTIONS: readonly ReportSection[] = ['summary', 'monthly', 'categories', 'accounts', 'top'];
export type ReportFormat = 'pdf' | 'csv';

/** Готовий файл звіту. */
export type ExportedFile = { body: Buffer; contentType: string; fileName: string };

export const UPLOAD_KINDS = ['avatar', 'goal', 'attachment'] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
