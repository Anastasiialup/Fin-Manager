'use client';

import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { TransactionDialog } from './TransactionDialog';
import { Button } from 'components/ui/Button';

export function AddTransactionButton({ currency }: { currency: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <Button icon={ <Plus size={ 16 } /> } onClick={ () => setOpen(true) }>Додати операцію</Button>
      <TransactionDialog
        open={ open }
        onClose={ () => setOpen(false) }
        onSaved={ () => router.refresh() }
        defaultCurrency={ currency }
      />
    </>
  );
}
