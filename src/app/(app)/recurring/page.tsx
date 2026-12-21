import type { Metadata } from 'next';
import { RecurringView } from 'features/recurring/RecurringView';

export const metadata: Metadata = { title: 'Регулярні платежі' };

export default function RecurringPage() {
  return <RecurringView />;
}
