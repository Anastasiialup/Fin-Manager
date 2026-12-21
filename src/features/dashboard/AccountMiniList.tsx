import { formatMoney, toMinor } from '@fin/shared/money';
import { Lock } from 'lucide-react';
import { AccountIcon } from '../accounts/shared';
import type { AccountDto } from '../types';

export function AccountMiniList({ accounts }: { accounts: AccountDto[] }) {
  return (
    <ul className="divide-y divide-line-soft">
      {
        accounts.map((a) => (
          <li key={ a.id } className="flex items-center gap-3 px-5 py-2.5">
            <AccountIcon account={ a } size={ 30 } />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px]">{ a.name }</span>
              {
                a.type === 'jar' && a.progress !== null && (
                  <span className="mt-1 block h-1 overflow-hidden rounded-full bg-line-soft">
                    <span className="block h-full rounded-full bg-ochre" style={ { width: `${a.progress * 100}%` } } />
                  </span>
                )
              }
            </span>
            { a.lockedNow && <Lock size={ 13 } className="text-faint" aria-label="заблоковано" /> }
            <span className="num text-[14px] font-medium">{ formatMoney(toMinor(a.balance), a.currency, { compact: true }) }</span>
          </li>
        ))
      }
    </ul>
  );
}
