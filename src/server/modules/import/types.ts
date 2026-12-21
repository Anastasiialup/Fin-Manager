import type { Minor } from '../../../shared/money';

/** Рядок виписки в єдиному форматі незалежно від банку. */
export type StatementRow = {
  externalId: string;
  occurredOn: string; // YYYY-MM-DD
  amount: Minor; // зі знаком: від'ємне — витрата
  currency: string;
  description: string;
  mcc?: number;
  bankCategory?: string;
};

export type PreviewRow = {
  externalId: string;
  occurredOn: string;
  type: 'income' | 'expense';
  amount: string;
  description: string;
  categoryId: number | null;
  reason: string | null;
  duplicate: boolean;
};
