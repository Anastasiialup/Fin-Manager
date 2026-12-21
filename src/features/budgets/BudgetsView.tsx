'use client';

import { dayOfMonth, daysInMonth, todayISO } from '@fin/shared/dates';
import { formatMoney, fromMinor } from '@fin/shared/money';
import { Gauge, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import useSWR from 'swr';
import type { BudgetView, CategoryDto, ProfileDto } from '../types';
import { Button, IconButton } from 'components/ui/Button';
import { ConfirmDialog, Dialog } from 'components/ui/Dialog';
import { Field } from 'components/ui/Field';
import { CategoryTag, Progress } from 'components/ui/Money';
import { EmptyState, PageHeader, Panel, Skeleton } from 'components/ui/Panel';
import { api, ApiError, fetcher } from 'lib/api-client';
import { cn } from 'lib/cn';
import { notify } from 'lib/toast';

const STATUS = {
  ok: { label: 'У межах', cls: 'bg-income-soft text-income' },
  warning: { label: 'Ризик перевищення', cls: 'bg-ochre-soft text-ochre' },
  over: { label: 'Перевищено', cls: 'bg-expense-soft text-expense' },
} as const;

export function BudgetsView() {
  const { data: budgets, mutate, isLoading } = useSWR<BudgetView[]>('/api/budgets', fetcher);
  const { data: categories } = useSWR<CategoryDto[]>('/api/categories', fetcher);
  const { data: profile } = useSWR<ProfileDto>('/api/profile', fetcher);
  const currency = profile?.baseCurrency ?? 'UAH';

  const [editing, setEditing] = useState<BudgetView | 'new' | null>(null);
  const [deleting, setDeleting] = useState<BudgetView | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [limit, setLimit] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const today = todayISO();
  const dayShare = dayOfMonth(today) / daysInMonth(today);
  const used = new Set(budgets?.map((b) => b.categoryId));
  const available = (categories ?? []).filter((c) => c.type === 'expense' && !used.has(c.id));
  const totalLimit = budgets?.reduce((a, b) => a + b.limit, 0) ?? 0;
  const totalSpent = budgets?.reduce((a, b) => a + b.spent, 0) ?? 0;

  function open(target: BudgetView | 'new') {
    setError(undefined);
    setEditing(target);
    setCategoryId(target === 'new' ? String(available[0]?.id ?? '') : String(target.categoryId));
    setLimit(target === 'new' ? '' : fromMinor(target.limit));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      const monthlyLimit = limit.replace(',', '.').replace(/\s/g, '');
      if (editing === 'new') {
        await api('/api/budgets', { method: 'POST', body: { categoryId: Number(categoryId), monthlyLimit } });
        notify.success('Бюджет створено');
      } else if (editing) {
        await api(`/api/budgets/${editing.id}`, { method: 'PATCH', body: { monthlyLimit } });
        notify.success('Бюджет оновлено');
      }
      setEditing(null);
      mutate();
    } catch (err) {
      setError(err instanceof ApiError ? (err.fieldErrors.monthlyLimit ?? err.message) : 'Не вдалося зберегти');
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api(`/api/budgets/${deleting.id}`, { method: 'DELETE' });
      notify.success('Бюджет видалено');
      setDeleting(null);
      mutate();
    } catch (err) {
      notify.error(err);
    }
  }

  return (
    <>
      <PageHeader
        title="Бюджети"
        description="Місячні ліміти для категорій витрат. Позначка на смузі показує, яка частина місяця вже минула: якщо заливка її обганяє, ви витрачаєте швидше, ніж планували."
        actions={ <Button icon={ <Plus size={ 16 } /> } onClick={ () => open('new') } disabled={ !available.length && Boolean(categories) }>Новий бюджет</Button> }
      />

      {
        budgets && budgets.length > 0 && (
          <dl className="mb-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-[var(--radius-panel)] border border-line bg-surface px-5 py-4">
              <dt className="text-[13px] text-muted">Заплановано на місяць</dt>
              <dd className="num mt-1 font-display text-xl font-medium">{ formatMoney(totalLimit, currency, { compact: true }) }</dd>
            </div>
            <div className="rounded-[var(--radius-panel)] border border-line bg-surface px-5 py-4">
              <dt className="text-[13px] text-muted">Витрачено</dt>
              <dd className="num mt-1 font-display text-xl font-medium">{ formatMoney(totalSpent, currency, { compact: true }) }</dd>
            </div>
            <div className="rounded-[var(--radius-panel)] border border-line bg-surface px-5 py-4">
              <dt className="text-[13px] text-muted">Залишок</dt>
              <dd className={ cn('num mt-1 font-display text-xl font-medium', totalLimit - totalSpent < 0 && 'text-expense') }>
                { formatMoney(totalLimit - totalSpent, currency, { compact: true }) }
              </dd>
            </div>
          </dl>
        )
      }

      <Panel flush>
        { isLoading && <div className="space-y-4 p-5">{ [0, 1, 2].map((i) => <Skeleton key={ i } className="h-12" />) }</div> }
        {
          budgets?.length === 0 && (
            <EmptyState
              icon={ <Gauge size={ 22 } /> }
              title="Бюджетів поки немає"
              text="Почніть з категорії, на яку найчастіше витрачаєте більше, ніж хотілося б: кафе, покупки чи таксі."
              action={ <Button icon={ <Plus size={ 16 } /> } onClick={ () => open('new') }>Створити бюджет</Button> }
            />
          )
        }
        <ul className="divide-y divide-line-soft">
          {
            budgets?.map((b) => {
              const s = STATUS[b.status];
              return (
                <li key={ b.id } className="group grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,14rem)_1fr_auto] sm:items-center sm:gap-6">
                  <div className="min-w-0">
                    <CategoryTag name={ b.categoryName } color={ b.categoryColor } />
                    <span className={ cn('mt-1.5 inline-block rounded-full px-2 py-0.5 text-[12px] font-medium', s.cls) }>{ s.label }</span>
                  </div>
                  <div>
                    <div className="relative">
                      <Progress value={ b.pct } tone={ b.status === 'over' ? 'expense' : b.status === 'warning' ? 'ochre' : 'forest' } label={ `Використано бюджету ${b.categoryName}` } />
                      <span className="absolute -top-1 h-4 w-0.5 rounded bg-ink/60" style={ { left: `${dayShare * 100}%` } } title="Сьогодні" aria-hidden />
                    </div>
                    <p className="num mt-1.5 text-[13px] text-muted">
                      { formatMoney(b.spent, currency) } з { formatMoney(b.limit, currency) }
                      {
                        b.remaining >= 0
                          ? `, залишилось ${formatMoney(b.remaining, currency, { compact: true })}`
                          : `, понад ліміт ${formatMoney(-b.remaining, currency, { compact: true })}`
                      }
                      { b.status === 'warning' && b.projected > b.limit && `. Прогноз: ${formatMoney(b.projected, currency, { compact: true })}` }
                    </p>
                  </div>
                  <div className="flex gap-0.5 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    <IconButton label="Змінити ліміт" onClick={ () => open(b) }><Pencil size={ 15 } /></IconButton>
                    <IconButton label="Видалити бюджет" className="hover:text-expense" onClick={ () => setDeleting(b) }><Trash2 size={ 15 } /></IconButton>
                  </div>
                </li>
              );
            })
          }
        </ul>
      </Panel>

      <Dialog
        open={ Boolean(editing) }
        onClose={ () => setEditing(null) }
        title={ editing === 'new' ? 'Новий бюджет' : 'Змінити ліміт' }
        footer={
          (
            <>
              <Button variant="secondary" onClick={ () => setEditing(null) }>Скасувати</Button>
              <Button type="submit" form="budget-form" loading={ saving }>Зберегти</Button>
            </>
          )
        }
      >
        <form id="budget-form" onSubmit={ save } className="flex flex-col gap-4 pb-4">
          {
            editing === 'new' ? (
              <Field label="Категорія витрат">
                <select className="control" value={ categoryId } onChange={ (e) => setCategoryId(e.target.value) } required>
                  { available.map((c) => <option key={ c.id } value={ c.id }>{ c.name }</option>) }
                </select>
              </Field>
            ) : editing && <p className="text-sm"><CategoryTag name={ editing.categoryName } color={ editing.categoryColor } /></p>
          }
          <Field label={ `Ліміт на місяць, ${currency}` } error={ error }>
            <input className="control num" inputMode="decimal" value={ limit } onChange={ (e) => setLimit(e.target.value) } placeholder="5000" required autoFocus />
          </Field>
        </form>
      </Dialog>

      <ConfirmDialog
        open={ Boolean(deleting) }
        title="Видалити бюджет?"
        message={ `Ліміт для категорії «${deleting?.categoryName}» буде прибрано. Операції залишаться без змін.` }
        confirmLabel="Видалити"
        onConfirm={ remove }
        onClose={ () => setDeleting(null) }
      />
    </>
  );
}
