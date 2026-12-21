'use client';

import { formatDate } from '@fin/shared/dates';
import { formatMoney, toMinor } from '@fin/shared/money';
import {
  Archive, ArchiveRestore, ArrowLeftRight, Pencil, Plus, Trash2, Undo2,
} from 'lucide-react';
import { useState } from 'react';
import useSWR from 'swr';
import type { AccountDto, TransferDto } from '../types';
import { AccountDialog, TransferDialog } from './dialogs';
import { ACCOUNT_META, AccountIcon, balanceLabel } from './shared';
import { Button, IconButton } from 'components/ui/Button';
import { ConfirmDialog } from 'components/ui/Dialog';
import { EmptyState, PageHeader, Panel, Skeleton } from 'components/ui/Panel';
import { api, fetcher } from 'lib/api-client';
import { cn } from 'lib/cn';
import { notify } from 'lib/toast';

const KIND_LABEL: Record<TransferDto['kind'], string> = { manual: 'Переказ', roundup: 'Заокруглення', goal: 'Ціль' };

export function AccountsView() {
  const { data: all, mutate, isLoading } = useSWR<AccountDto[]>('/api/accounts?archived=1', fetcher);
  const { data: transfers, mutate: mutateTransfers } = useSWR<TransferDto[]>('/api/transfers', fetcher);
  const [dialog, setDialog] = useState<{ open: boolean; account: AccountDto | null }>({ open: false, account: null });
  const [transferOpen, setTransferOpen] = useState(false);
  const [deleting, setDeleting] = useState<AccountDto | null>(null);

  const refresh = () => { mutate(); mutateTransfers(); };
  const accounts = (all ?? []).filter((a) => a.type !== 'jar');
  const active = accounts.filter((a) => !a.archived);
  const archived = accounts.filter((a) => a.archived);

  const totals = new Map<string, number>();
  (all ?? []).filter((a) => !a.archived).forEach((a) => totals.set(a.currency, (totals.get(a.currency) ?? 0) + toMinor(a.balance)));

  async function setArchived(a: AccountDto, value: boolean) {
    try {
      await api(`/api/accounts/${a.id}`, { method: 'PATCH', body: { archived: value } });
      notify.success(value ? 'Рахунок перенесено в архів' : 'Рахунок відновлено');
      refresh();
    } catch (err) {
      notify.error(err);
    }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api(`/api/accounts/${deleting.id}`, { method: 'DELETE' });
      notify.success('Рахунок видалено');
      setDeleting(null);
      refresh();
    } catch (err) {
      notify.error(err);
      setDeleting(null);
    }
  }

  async function undoTransfer(t: TransferDto) {
    try {
      await api(`/api/transfers/${t.id}`, { method: 'DELETE' });
      notify.success('Переказ скасовано');
      refresh();
    } catch (err) {
      notify.error(err);
    }
  }

  return (
    <>
      <PageHeader
        title="Рахунки"
        description="Картки, готівка й депозити. Перекази між ними не впливають на доходи й витрати."
        actions={
          (
            <>
              <Button variant="secondary" icon={ <ArrowLeftRight size={ 16 } /> } onClick={ () => setTransferOpen(true) }>Переказ</Button>
              <Button icon={ <Plus size={ 16 } /> } onClick={ () => setDialog({ open: true, account: null }) }>Новий рахунок</Button>
            </>
          )
        }
      />

      {
        totals.size > 0 && (
          <dl className="mb-5 flex flex-wrap gap-x-10 gap-y-2">
            {
              [...totals].map(([cur, sum]) => (
                <div key={ cur }>
                  <dt className="text-[13px] text-muted">Усього в { cur }, разом зі скарбничками</dt>
                  <dd className="num font-display text-2xl font-medium tracking-tight">{ formatMoney(sum, cur) }</dd>
                </div>
              ))
            }
          </dl>
        )
      }

      { isLoading && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{ [0, 1, 2].map((i) => <Skeleton key={ i } className="h-36" />) }</div> }

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {
          active.map((a, i) => (
            <li
              key={ a.id }
              className="group rise relative overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface p-5"
              style={ { animationDelay: `${i * 50}ms` } }
            >
              <div className="absolute inset-x-0 top-0 h-1" style={ { background: a.color } } aria-hidden />
              <div className="flex items-start gap-3">
                <AccountIcon account={ a } />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{ a.name }</p>
                  <p className="text-[13px] text-muted">{ ACCOUNT_META[a.type].label }, { a.currency }</p>
                </div>
                <div className="flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                  <IconButton label="Налаштування" onClick={ () => setDialog({ open: true, account: a }) }><Pencil size={ 15 } /></IconButton>
                  <IconButton label="В архів" onClick={ () => setArchived(a, true) }><Archive size={ 15 } /></IconButton>
                </div>
              </div>
              <p className={ cn('num mt-5 font-display text-[1.7rem] leading-none font-medium tracking-tight', toMinor(a.balance) < 0 && 'text-expense') }>
                { balanceLabel(a) }
              </p>
            </li>
          ))
        }
        {
          !isLoading && (
            <li>
              <button
                type="button"
                onClick={ () => setDialog({ open: true, account: null }) }
                className="flex h-full min-h-[136px] w-full flex-col items-center justify-center gap-2 rounded-[var(--radius-panel)] border border-dashed border-[#c3cac1] text-sm text-muted transition-colors hover:border-forest hover:text-forest"
              >
                <Plus size={ 20 } aria-hidden /> Додати рахунок
              </button>
            </li>
          )
        }
      </ul>

      <Panel title="Історія переказів" description="Між рахунками, у скарбнички й заокруглення" className="mt-8" flush>
        {
          transfers?.length ? (
            <div className="max-h-[480px] overflow-auto">
              <table className="data-table text-[14px]">
                <thead>
                  <tr>
                    <th>Дата</th>
                    <th>Звідки → куди</th>
                    <th className="hidden sm:table-cell">Тип</th>
                    <th className="text-right">Сума</th>
                    <th className="w-12"><span className="sr-only">Дії</span></th>
                  </tr>
                </thead>
                <tbody>
                  {
                    transfers.map((t) => (
                      <tr key={ t.id }>
                        <td className="num w-28 text-muted">{ formatDate(t.occurredOn) }</td>
                        <td>
                          <span>{ t.fromName } <span className="text-faint">→</span> { t.toName }</span>
                          { t.note && <span className="block text-[12px] text-faint">{ t.note }</span> }
                        </td>
                        <td className="hidden sm:table-cell">
                          <span className={
                            cn(
                              'rounded-full px-2 py-0.5 text-[12px]',
                              t.kind === 'roundup' ? 'bg-ochre-soft text-ochre' : t.kind === 'goal' ? 'bg-mint-soft text-forest' : 'bg-sunken text-muted',
                            )
                          }
                          >
                            { KIND_LABEL[t.kind] }
                          </span>
                        </td>
                        <td className="num text-right font-medium">
                          { formatMoney(toMinor(t.amount), t.fromCurrency) }
                          { t.fromCurrency !== t.toCurrency && <span className="block text-[12px] text-faint">{ formatMoney(toMinor(t.amountTo), t.toCurrency) }</span> }
                        </td>
                        <td>
                          <div className="row-actions flex justify-end">
                            <IconButton label="Скасувати переказ" onClick={ () => undoTransfer(t) }><Undo2 size={ 15 } /></IconButton>
                          </div>
                        </td>
                      </tr>
                    ))
                  }
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={ <ArrowLeftRight size={ 20 } /> } title="Переказів ще не було" text="Переказ між картою і готівкою чи поповнення скарбнички з’являться тут." />
          )
        }
      </Panel>

      {
        archived.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-3 text-[15px] font-semibold">Архів</h2>
            <ul className="divide-y divide-line-soft rounded-[var(--radius-panel)] border border-line bg-surface">
              {
                archived.map((a) => (
                  <li key={ a.id } className="flex items-center gap-3 px-5 py-3 text-muted">
                    <AccountIcon account={ a } size={ 28 } />
                    <span className="flex-1">{ a.name }</span>
                    <span className="num">{ balanceLabel(a) }</span>
                    <IconButton label="Відновити" onClick={ () => setArchived(a, false) }><ArchiveRestore size={ 15 } /></IconButton>
                    <IconButton label="Видалити" className="hover:text-expense" onClick={ () => setDeleting(a) }><Trash2 size={ 15 } /></IconButton>
                  </li>
                ))
              }
            </ul>
          </section>
        )
      }

      <AccountDialog
        open={ dialog.open }
        account={ dialog.account }
        accounts={ all }
        onClose={ () => setDialog({ open: false, account: null }) }
        onSaved={ refresh }
      />
      <TransferDialog open={ transferOpen } accounts={ all } onClose={ () => setTransferOpen(false) } onSaved={ refresh } />
      <ConfirmDialog
        open={ Boolean(deleting) }
        title="Видалити рахунок?"
        message={ deleting?.activity ? 'На рахунку є операції — його можна лише тримати в архіві.' : `Рахунок «${deleting?.name}» буде видалено.` }
        confirmLabel="Видалити"
        onConfirm={ remove }
        onClose={ () => setDeleting(null) }
      />
    </>
  );
}
