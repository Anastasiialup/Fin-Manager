export type { StatementRow } from '@fin/shared/contracts';

/** Рядок попереднього перегляду імпорту: що буде створено і з якою категорією. */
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
