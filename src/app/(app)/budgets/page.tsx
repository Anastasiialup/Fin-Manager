import type { Metadata } from 'next';
import { BudgetsView } from 'features/budgets/BudgetsView';

export const metadata: Metadata = { title: 'Бюджети' };

export default function BudgetsPage() {
  return <BudgetsView />;
}
