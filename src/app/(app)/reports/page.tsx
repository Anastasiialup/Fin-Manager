import type { Metadata } from 'next';
import { ReportsView } from 'features/reports/ReportsView';

export const metadata: Metadata = { title: 'Звіти' };

export default function ReportsPage() {
  return <ReportsView />;
}
