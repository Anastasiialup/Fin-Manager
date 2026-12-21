import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TransactionsView } from 'features/transactions/TransactionsView';

export const metadata: Metadata = { title: 'Операції' };

export default function TransactionsPage() {
  return (
    <Suspense>
      <TransactionsView />
    </Suspense>
  );
}
