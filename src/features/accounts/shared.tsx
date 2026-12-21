'use client';

import { formatMoney, toMinor } from '@fin/shared/money';
import { CreditCard, Landmark, PiggyBank, Wallet, type LucideIcon } from 'lucide-react';
import useSWR from 'swr';
import type { AccountDto } from '../types';
import { fetcher } from 'lib/api-client';
import { cn } from 'lib/cn';

export const ACCOUNT_META: Record<AccountDto['type'], { label: string; icon: LucideIcon }> = {
  card: { label: 'Картка', icon: CreditCard },
  cash: { label: 'Готівка', icon: Wallet },
  deposit: { label: 'Депозит', icon: Landmark },
  jar: { label: 'Скарбничка', icon: PiggyBank },
};

export function useAccounts() {
  return useSWR<AccountDto[]>('/api/accounts', fetcher);
}

export function AccountIcon({ account, size = 36 }: { account: Pick<AccountDto, 'type' | 'color'>; size?: number }) {
  const Icon = ACCOUNT_META[account.type].icon;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-[10px] text-white"
      style={ { width: size, height: size, background: account.color } }
      aria-hidden
    >
      <Icon size={ Math.round(size * 0.5) } strokeWidth={ 1.8 } />
    </span>
  );
}

export const balanceLabel = (a: Pick<AccountDto, 'balance' | 'currency'>) => formatMoney(toMinor(a.balance), a.currency);

type SelectProps = {
  value: string;
  onChange: (value: string) => void;
  accounts: AccountDto[] | undefined;
  filter?: (a: AccountDto) => boolean;
  placeholder?: string;
  className?: string;
  id?: string;
};

/** Список рахунків з балансом і валютою; заблоковані скарбнички позначені. */
export function AccountSelect({
  value, onChange, accounts, filter, placeholder = 'Оберіть рахунок', className, ...rest
}: SelectProps) {
  const list = (accounts ?? []).filter((a) => !a.archived && (!filter || filter(a)));
  return (
    <select className={ cn('control', className) } value={ value } onChange={ (e) => onChange(e.target.value) } { ...rest }>
      <option value="" disabled>{ placeholder }</option>
      {
        list.map((a) => (
          <option key={ a.id } value={ a.id } disabled={ a.lockedNow }>
            { a.name } · { balanceLabel(a) }{ a.lockedNow ? ' · заблоковано' : '' }
          </option>
        ))
      }
    </select>
  );
}
