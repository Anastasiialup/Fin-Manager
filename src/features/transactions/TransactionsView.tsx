'use client';

import { addMonths, formatDate, monthStart, todayISO } from '@fin/shared/dates';
import { formatMoney, toMinor } from '@fin/shared/money';
import {
  ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Inbox, Pencil, Plus, Repeat, Search, Trash2, X,
} from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import useSWR from 'swr';
import { useAccounts } from '../accounts/shared';
import type { CategoryDto, TransactionDto, TransactionsPage } from '../types';
import { CurrencyConverterDialog } from './CurrencyConverterDialog';
import { TransactionDialog } from './TransactionDialog';
import { Button, IconButton } from 'components/ui/Button';
import { ConfirmDialog } from 'components/ui/Dialog';
import { CategoryTag, Money } from 'components/ui/Money';
import { EmptyState, PageHeader, Skeleton } from 'components/ui/Panel';
import { api, fetcher } from 'lib/api-client';
import { cn } from 'lib/cn';
import { notify } from 'lib/toast';

type SortKey = 'occurredOn' | 'amountBase' | 'category';

const PERIODS = [
  { id: 'month', label: 'Цей місяць' },
  { id: 'prev', label: 'Минулий місяць' },
  { id: '3m', label: '3 місяці' },
  { id: 'year', label: 'Цей рік' },
  { id: 'all', label: 'Увесь час' },
  { id: 'custom', label: 'Свій період' },
] as const;

function periodRange(id: string): { from?: string; to?: string } {
  const today = todayISO();
  const cm = monthStart(today);
  const lastDay = (start: string) => {
    const d = new Date(`${addMonths(start, 1)}T00:00:00Z`);
    d.setUTCDate(0);
    return d.toISOString().slice(0, 10);
  };
  switch (id) {
    case 'month': return { from: cm, to: lastDay(cm) };
    case 'prev': return { from: addMonths(cm, -1), to: lastDay(addMonths(cm, -1)) };
    case '3m': return { from: addMonths(cm, -2), to: lastDay(cm) };
    case 'year': return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    default: return {};
  }
}

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function TransactionsView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // стан фільтрів живе в URL: посиланням на відфільтрований список можна поділитися, «Назад» працює
  const get = (k: string, d = '') => params.get(k) ?? d;
  const period = get('period', 'all');
  const type = get('type');
  const categoryId = get('category');
  const accountId = get('account');
  const sort = get('sort', 'occurredOn') as SortKey;
  const order = get('order', 'desc');
  const page = Number(get('page', '1')) || 1;
  const pageSize = Number(get('size', '20')) || 20;
  const [search, setSearch] = useState(get('q'));
  const q = useDebounced(search.trim());
  const range = period === 'custom' ? { from: get('from') || undefined, to: get('to') || undefined } : periodRange(period);

  function update(patch: Record<string, string | null>, resetPage = true) {
    const next = new URLSearchParams(params.toString());
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    if (resetPage) next.delete('page');
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }

  useEffect(() => {
    if (q !== get('q')) update({ q: q || null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const query = useMemo(() => {
    const s = new URLSearchParams({ page: String(page), pageSize: String(pageSize), sort, order });
    if (type) s.set('type', type);
    if (categoryId) s.set('categoryId', categoryId);
    if (accountId) s.set('accountId', accountId);
    if (range.from) s.set('from', range.from);
    if (range.to) s.set('to', range.to);
    if (q) s.set('q', q);
    return s.toString();
  }, [page, pageSize, sort, order, type, categoryId, accountId, range.from, range.to, q]);

  const {
    data, error, isLoading, mutate,
  } = useSWR<TransactionsPage>(`/api/transactions?${query}`, fetcher, { keepPreviousData: true });
  const { data: categories } = useSWR<CategoryDto[]>('/api/categories', fetcher);
  const { data: accounts } = useAccounts();

  const [editing, setEditing] = useState<TransactionDto | null>(null);
  const [creating, setCreating] = useState(false);
  const [converter, setConverter] = useState(false);
  const [deleting, setDeleting] = useState<TransactionDto | null>(null);
  const [busy, setBusy] = useState(false);

  const filtersActive = Boolean(type || categoryId || accountId || q || period !== 'all');
  const base = data?.baseCurrency ?? 'UAH';

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/api/transactions/${deleting.id}`, { method: 'DELETE' });
      notify.success('Операцію видалено');
      setDeleting(null);
      mutate();
    } catch (err) {
      notify.error(err);
    } finally {
      setBusy(false);
    }
  }

  function SortHeader({
    k, children, align, className,
  }: { k: SortKey; children: ReactNode; align?: 'right'; className?: string }) {
    const active = sort === k;
    const Icon = order === 'asc' ? ArrowUp : ArrowDown;
    return (
      <th aria-sort={ active ? (order === 'asc' ? 'ascending' : 'descending') : 'none' } className={ cn(align === 'right' && 'text-right', className) }>
        <button
          type="button"
          onClick={ () => update({ sort: k, order: active && order === 'desc' ? 'asc' : 'desc' }) }
          className={ cn('inline-flex items-center gap-1 hover:text-ink', active && 'text-ink', align === 'right' && 'flex-row-reverse') }
        >
          { children }
          <Icon size={ 13 } className={ active ? 'opacity-100' : 'opacity-0' } aria-hidden />
        </button>
      </th>
    );
  }

  const exportHref = `/api/transactions/export?${query}`;
  const from = data ? (data.page - 1) * data.pageSize + 1 : 0;
  const to = data ? Math.min(data.total, data.page * data.pageSize) : 0;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const income = data ? toMinor(data.totals.income) : 0;
  const expense = data ? toMinor(data.totals.expense) : 0;

  return (
    <>
      <PageHeader
        title="Операції"
        description="Усі доходи й витрати. Шукайте за коментарем, фільтруйте за періодом і вивантажуйте в Excel."
        actions={
          (
            <>
              <Button variant="ghost" icon={ <Repeat size={ 16 } /> } onClick={ () => setConverter(true) }>Конвертер</Button>
              <a
                href={ exportHref }
                className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] border border-line bg-surface px-4 text-sm font-medium hover:bg-sunken"
              >
                <Download size={ 16 } aria-hidden /> CSV
              </a>
              <Button icon={ <Plus size={ 16 } /> } onClick={ () => setCreating(true) }>Додати</Button>
            </>
          )
        }
      />

      { /* фільтри */ }
      <div className="mb-4 flex flex-col gap-3 rounded-[var(--radius-panel)] border border-line bg-surface p-3 lg:flex-row lg:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Пошук</span>
          <Search size={ 16 } className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" aria-hidden />
          <input
            type="search"
            className="control pl-9"
            placeholder="Пошук за коментарем або категорією"
            value={ search }
            onChange={ (e) => setSearch(e.target.value) }
          />
        </label>
        <div role="radiogroup" aria-label="Тип" className="flex shrink-0 rounded-lg bg-sunken p-1">
          {
            [['', 'Усі'], ['expense', 'Витрати'], ['income', 'Доходи']].map(([v, l]) => (
              <button
                key={ v }
                type="button"
                role="radio"
                aria-checked={ type === v }
                onClick={ () => update({ type: v || null, category: null }) }
                className={ cn('h-8 rounded-md px-3 text-[13px] font-medium', type === v ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink') }
              >
                { l }
              </button>
            ))
          }
        </div>
        <select
          aria-label="Категорія"
          className="control lg:w-48"
          value={ categoryId }
          onChange={ (e) => update({ category: e.target.value || null }) }
        >
          <option value="">Усі категорії</option>
          <option value="none">Без категорії</option>
          {
            (categories ?? []).filter((c) => !type || c.type === type).map((c) => (
              <option key={ c.id } value={ c.id }>{ c.name }</option>
            ))
          }
        </select>
        <select
          aria-label="Рахунок"
          className="control lg:w-44"
          value={ accountId }
          onChange={ (e) => update({ account: e.target.value || null }) }
        >
          <option value="">Усі рахунки</option>
          { (accounts ?? []).map((a) => <option key={ a.id } value={ a.id }>{ a.name }</option>) }
        </select>
        <select
          aria-label="Період"
          className="control lg:w-44"
          value={ period }
          onChange={ (e) => update({ period: e.target.value === 'all' ? null : e.target.value }) }
        >
          { PERIODS.map((p) => <option key={ p.id } value={ p.id }>{ p.label }</option>) }
        </select>
        {
          filtersActive && (
            <Button
              variant="ghost"
              size="sm"
              icon={ <X size={ 14 } /> }
              onClick={ () => { setSearch(''); router.replace(pathname, { scroll: false }); } }
            >
            Скинути
            </Button>
          )
        }
      </div>

      {
        period === 'custom' && (
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2">Від
              <input type="date" className="control w-auto" value={ get('from') } onChange={ (e) => update({ from: e.target.value || null }) } />
            </label>
            <label className="flex items-center gap-2">до
              <input type="date" className="control w-auto" value={ get('to') } onChange={ (e) => update({ to: e.target.value || null }) } />
            </label>
          </div>
        )
      }

      { /* підсумки за фільтром */ }
      {
        data && data.total > 0 && (
          <dl className="mb-4 grid grid-cols-2 gap-3 sm:max-w-xl sm:grid-cols-3">
            <div className="rounded-lg bg-income-soft px-4 py-2.5">
              <dt className="text-[12px] text-income">Доходи</dt>
              <dd className="num font-medium text-income">{ formatMoney(income, base) }</dd>
            </div>
            <div className="rounded-lg bg-expense-soft px-4 py-2.5">
              <dt className="text-[12px] text-expense">Витрати</dt>
              <dd className="num font-medium text-expense">{ formatMoney(expense, base) }</dd>
            </div>
            <div className="col-span-2 rounded-lg bg-surface px-4 py-2.5 ring-1 ring-line sm:col-span-1">
              <dt className="text-[12px] text-muted">Різниця</dt>
              <dd className="num font-medium">{ formatMoney(income - expense, base) }</dd>
            </div>
          </dl>
        )
      }

      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface">
        <div className="max-h-[70vh] overflow-auto">
          <table className="data-table text-[14px]">
            <caption className="sr-only">Список операцій</caption>
            <thead>
              <tr>
                <SortHeader k="occurredOn">Дата</SortHeader>
                <th>Опис</th>
                <SortHeader k="category" className="hidden md:table-cell">Категорія</SortHeader>
                <SortHeader k="amountBase" align="right">Сума</SortHeader>
                <th className="w-24"><span className="sr-only">Дії</span></th>
              </tr>
            </thead>
            <tbody aria-busy={ isLoading }>
              {
                isLoading && !data && Array.from({ length: 6 }, (_, i) => (
                  <tr key={ i }>
                    { [0, 1, 2, 3, 4].map((j) => <td key={ j } className={ j === 2 ? 'hidden md:table-cell' : undefined }><Skeleton className="h-4" /></td>) }
                  </tr>
                ))
              }
              {
                data?.items.map((t) => (
                  <tr key={ t.id }>
                    <td className="num w-28 whitespace-nowrap text-muted">
                      <span className="hidden sm:inline">{ formatDate(t.occurredOn) }</span>
                      <span className="sm:hidden">{ formatDate(t.occurredOn).slice(0, 5) }</span>
                    </td>
                    <td className="max-w-[22rem]">
                      <span className="line-clamp-1">{ t.description || <span className="text-faint">{ t.type === 'income' ? 'Дохід' : 'Витрата' }</span> }</span>
                      <span className="mt-0.5 hidden text-[12px] text-faint md:block">
                        { t.accountName }{ t.source !== 'manual' && ` · ${({ recurring: 'регулярний платіж', monobank: 'Monobank', csv: 'імпорт CSV' } as Record<string, string>)[t.source] ?? t.source}` }
                      </span>
                      <span className="mt-0.5 block text-[12px] text-muted md:hidden"><CategoryTag name={ t.categoryName } color={ t.categoryColor } /></span>
                    </td>
                    <td className="hidden max-w-[14rem] md:table-cell"><CategoryTag name={ t.categoryName } color={ t.categoryColor } /></td>
                    <td className="text-right">
                      <Money value={ t.amount } currency={ t.currency } type={ t.type } className="font-medium" />
                      {
                        t.currency !== base && (
                          <span className="num block text-[12px] text-faint">{ formatMoney(toMinor(t.amountBase), base) }</span>
                        )
                      }
                    </td>
                    <td>
                      <div className="row-actions flex justify-end gap-0.5">
                        <IconButton label="Редагувати" onClick={ () => setEditing(t) }><Pencil size={ 15 } /></IconButton>
                        <IconButton label="Видалити" className="hover:text-expense" onClick={ () => setDeleting(t) }><Trash2 size={ 15 } /></IconButton>
                      </div>
                    </td>
                  </tr>
                ))
              }
            </tbody>
          </table>

          {
            data && data.total === 0 && (
              <EmptyState
                icon={ <Inbox size={ 22 } /> }
                title={ filtersActive ? 'Нічого не знайдено' : 'Операцій ще немає' }
                text={ filtersActive ? 'Спробуйте змінити або скинути фільтри.' : 'Додайте перший дохід або витрату.' }
                action={
                  !filtersActive && (
                    <Button icon={ <Plus size={ 16 } /> } onClick={ () => setCreating(true) }>Додати операцію</Button>
                  )
                }
              />
            )
          }
          { error && <p className="p-6 text-center text-sm text-expense">{ error.message }</p> }
        </div>

        {
          data && data.total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-[13px] text-muted">
              <span className="num">{ from }–{ to } з { data.total }</span>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2">
                На сторінці
                  <select className="control h-8 w-20" value={ pageSize } onChange={ (e) => update({ size: e.target.value }) }>
                    { [10, 20, 50, 100].map((n) => <option key={ n }>{ n }</option>) }
                  </select>
                </label>
                <div className="flex items-center gap-1">
                  <IconButton label="Попередня сторінка" disabled={ page <= 1 } onClick={ () => update({ page: String(page - 1) }, false) } className="disabled:opacity-40">
                    <ChevronLeft size={ 16 } />
                  </IconButton>
                  <span className="num px-1">{ page } / { pages }</span>
                  <IconButton label="Наступна сторінка" disabled={ page >= pages } onClick={ () => update({ page: String(page + 1) }, false) } className="disabled:opacity-40">
                    <ChevronRight size={ 16 } />
                  </IconButton>
                </div>
              </div>
            </div>
          )
        }
      </div>

      <TransactionDialog
        open={ creating || Boolean(editing) }
        initial={ editing }
        defaultCurrency={ base }
        onClose={ () => { setCreating(false); setEditing(null); } }
        onSaved={ () => mutate() }
      />
      <ConfirmDialog
        open={ Boolean(deleting) }
        title="Видалити операцію?"
        message={
          deleting && (
            <>
              { deleting.description || 'Операцію' } на суму { formatMoney(toMinor(deleting.amount), deleting.currency) } від { formatDate(deleting.occurredOn) } буде видалено назавжди.
            </>
          )
        }
        confirmLabel="Видалити"
        loading={ busy }
        onConfirm={ remove }
        onClose={ () => setDeleting(null) }
      />
      <CurrencyConverterDialog open={ converter } onClose={ () => setConverter(false) } />
    </>
  );
}
