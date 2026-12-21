'use client';

import { formatDate, todayISO } from '@fin/shared/dates';
import { formatMoney, toMinor } from '@fin/shared/money';
import {
  CalendarClock, Pause, Pencil, Play, Plus, Repeat, Trash2,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { AccountSelect, useAccounts } from '../accounts/shared';
import type { CategoryDto, RecurringDto } from '../types';
import { Button, IconButton } from 'components/ui/Button';
import { ConfirmDialog, Dialog } from 'components/ui/Dialog';
import { Field } from 'components/ui/Field';
import { CategoryTag, Money } from 'components/ui/Money';
import { EmptyState, PageHeader, Skeleton } from 'components/ui/Panel';
import { api, ApiError, fetcher } from 'lib/api-client';
import { cn } from 'lib/cn';
import { notify } from 'lib/toast';

type Form = {
  type: 'income' | 'expense'; description: string; amount: string; accountId: string; categoryId: string;
  frequency: RecurringDto['frequency']; interval: string; startOn: string; endsOn: string;
};

const blank = (): Form => ({
  type: 'expense', description: '', amount: '', accountId: '', categoryId: '', frequency: 'monthly', interval: '1', startOn: todayISO(), endsOn: '',
});

function RecurringDialog({ open, rule, onClose, onSaved }: { open: boolean; rule: RecurringDto | null; onClose: () => void; onSaved: () => void }) {
  const { data: accounts } = useAccounts();
  const { data: categories } = useSWR<CategoryDto[]>(open ? '/api/categories' : null, fetcher);
  const [form, setForm] = useState<Form>(blank());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    const firstAccount = String(accounts?.find((a) => a.type !== 'jar')?.id ?? '');
    setForm(rule ? {
      type: rule.type,
      description: rule.description,
      amount: rule.amount,
      accountId: String(rule.accountId),
      categoryId: rule.categoryId ? String(rule.categoryId) : '',
      frequency: rule.frequency,
      interval: String(rule.interval),
      startOn: rule.startOn,
      endsOn: rule.endsOn ?? '',
    } : { ...blank(), accountId: firstAccount });
  }, [open, rule, accounts]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    const body = {
      type: form.type,
      description: form.description,
      amount: form.amount.replace(',', '.').replace(/\s/g, ''),
      accountId: Number(form.accountId),
      categoryId: form.categoryId ? Number(form.categoryId) : null,
      frequency: form.frequency,
      interval: Number(form.interval),
      startOn: form.startOn,
      endsOn: form.endsOn || null,
    };
    try {
      if (rule) await api(`/api/recurring/${rule.id}`, { method: 'PATCH', body });
      else await api('/api/recurring', { method: 'POST', body });
      notify.success(rule ? 'Збережено' : 'Регулярний платіж додано');
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) setErrors(Object.keys(err.fieldErrors).length ? err.fieldErrors : { description: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={ open }
      onClose={ onClose }
      title={ rule ? 'Редагувати платіж' : 'Новий регулярний платіж' }
      description="Операції створюються автоматично в день платежу"
      footer={
        (
          <>
            <Button variant="secondary" onClick={ onClose }>Скасувати</Button>
            <Button type="submit" form="rec-form" loading={ saving }>Зберегти</Button>
          </>
        )
      }
    >
      <form id="rec-form" onSubmit={ submit } className="flex flex-col gap-4 pb-4">
        <div role="radiogroup" aria-label="Тип" className="grid grid-cols-2 gap-1 rounded-lg bg-sunken p-1">
          {
            (['expense', 'income'] as const).map((t) => (
              <button
                key={ t }
                type="button"
                role="radio"
                aria-checked={ form.type === t }
                onClick={ () => setForm((f) => ({ ...f, type: t, categoryId: '' })) }
                className={ cn('h-9 rounded-md text-sm font-medium', form.type === t ? cn('bg-surface shadow-sm', t === 'income' ? 'text-income' : 'text-expense') : 'text-muted') }
              >
                { t === 'expense' ? 'Підписка чи витрата' : 'Дохід' }
              </button>
            ))
          }
        </div>
        <Field label="Назва" error={ errors.description }>
          <input className="control" value={ form.description } onChange={ (e) => set('description', e.target.value) } placeholder="Netflix, оренда, зарплата" required autoFocus />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Сума" error={ errors.amount }>
            <input className="control num" inputMode="decimal" value={ form.amount } onChange={ (e) => set('amount', e.target.value) } required />
          </Field>
          <Field label="Рахунок" error={ errors.accountId }>
            <AccountSelect accounts={ accounts } value={ form.accountId } onChange={ (v) => set('accountId', v) } filter={ (a) => a.type !== 'jar' } />
          </Field>
        </div>
        <Field label="Категорія">
          <select className="control" value={ form.categoryId } onChange={ (e) => set('categoryId', e.target.value) }>
            <option value="">Без категорії</option>
            { (categories ?? []).filter((c) => c.type === form.type).map((c) => <option key={ c.id } value={ c.id }>{ c.name }</option>) }
          </select>
        </Field>
        <div className="grid grid-cols-[6rem_1fr] gap-3">
          <Field label="Кожні">
            <select className="control" value={ form.interval } onChange={ (e) => set('interval', e.target.value) }>
              { Array.from({ length: 12 }, (_, i) => <option key={ i + 1 }>{ i + 1 }</option>) }
            </select>
          </Field>
          <Field label="Період">
            <select className="control" value={ form.frequency } onChange={ (e) => set('frequency', e.target.value as Form['frequency']) }>
              <option value="weekly">тиждень</option>
              <option value="monthly">місяць</option>
              <option value="yearly">рік</option>
            </select>
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Перший платіж" error={ errors.startOn } hint="Якщо дата в минулому, пропущені платежі буде створено">
            <input type="date" className="control" value={ form.startOn } onChange={ (e) => set('startOn', e.target.value) } required />
          </Field>
          <Field label="Завершити" hint="Необовʼязково" error={ errors.endsOn }>
            <input type="date" className="control" value={ form.endsOn } onChange={ (e) => set('endsOn', e.target.value) } />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

export function RecurringView() {
  const { data: rules, mutate, isLoading } = useSWR<RecurringDto[]>('/api/recurring', fetcher);
  const [dialog, setDialog] = useState<{ open: boolean; rule: RecurringDto | null }>({ open: false, rule: null });
  const [deleting, setDeleting] = useState<RecurringDto | null>(null);

  const monthly = (type: 'income' | 'expense') => {
    const byCur = new Map<string, number>();
    (rules ?? []).filter((r) => r.active && r.type === type)
      .forEach((r) => byCur.set(r.currency ?? 'UAH', (byCur.get(r.currency ?? 'UAH') ?? 0) + toMinor(r.monthlyEquivalent)));
    return [...byCur].map(([c, v]) => formatMoney(v, c)).join(' + ') || '—';
  };

  async function toggle(r: RecurringDto) {
    try {
      await api(`/api/recurring/${r.id}`, { method: 'PATCH', body: { active: !r.active } });
      notify.success(r.active ? 'Платіж призупинено' : 'Платіж відновлено');
      mutate();
    } catch (err) {
      notify.error(err);
    }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api(`/api/recurring/${deleting.id}`, { method: 'DELETE' });
      notify.success('Платіж видалено');
      setDeleting(null);
      mutate();
    } catch (err) {
      notify.error(err);
    }
  }

  return (
    <>
      <PageHeader
        title="Регулярні платежі"
        description="Підписки, оренда, зарплата. Операції зʼявляються самі в день платежу й враховуються в прогнозі."
        actions={ <Button icon={ <Plus size={ 16 } /> } onClick={ () => setDialog({ open: true, rule: null }) }>Новий платіж</Button> }
      />

      {
        rules && rules.length > 0 && (
          <dl className="mb-5 grid gap-3 sm:max-w-2xl sm:grid-cols-2">
            <div className="rounded-[var(--radius-panel)] border border-line bg-surface px-5 py-4">
              <dt className="text-[13px] text-muted">Регулярні витрати на місяць</dt>
              <dd className="num mt-1 font-display text-xl font-medium">{ monthly('expense') }</dd>
            </div>
            <div className="rounded-[var(--radius-panel)] border border-line bg-surface px-5 py-4">
              <dt className="text-[13px] text-muted">Регулярні доходи на місяць</dt>
              <dd className="num mt-1 font-display text-xl font-medium text-income">{ monthly('income') }</dd>
            </div>
          </dl>
        )
      }

      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface">
        { isLoading && <div className="space-y-3 p-5">{ [0, 1, 2].map((i) => <Skeleton key={ i } className="h-10" />) }</div> }
        {
          rules?.length === 0 && (
            <EmptyState
              icon={ <Repeat size={ 22 } /> }
              title="Регулярних платежів поки немає"
              text="Додайте підписки й щомісячні платежі — і більше не треба вносити їх вручну."
              action={ <Button icon={ <Plus size={ 16 } /> } onClick={ () => setDialog({ open: true, rule: null }) }>Новий платіж</Button> }
            />
          )
        }
        {
          rules && rules.length > 0 && (
            <div className="overflow-x-auto">
              <table className="data-table text-[14px]">
                <thead>
                  <tr>
                    <th>Платіж</th>
                    <th className="hidden md:table-cell">Рахунок</th>
                    <th>Як часто</th>
                    <th>Наступний</th>
                    <th className="text-right">Сума</th>
                    <th className="w-28"><span className="sr-only">Дії</span></th>
                  </tr>
                </thead>
                <tbody>
                  {
                    rules.map((r) => (
                      <tr key={ r.id } className={ cn(!r.active && 'opacity-55') }>
                        <td>
                          <span className="font-medium">{ r.description }</span>
                          <span className="mt-0.5 block text-[12px] text-muted"><CategoryTag name={ r.categoryName } color={ r.categoryColor } /></span>
                        </td>
                        <td className="hidden text-muted md:table-cell">{ r.accountName }</td>
                        <td className="text-muted">{ r.frequencyLabel }</td>
                        <td className="num whitespace-nowrap">
                          {
                            r.active
                              ? <span className="inline-flex items-center gap-1.5"><CalendarClock size={ 14 } className="text-faint" aria-hidden />{ formatDate(r.nextRunOn) }</span>
                              : <span className="text-faint">{ r.endsOn && r.nextRunOn > r.endsOn ? 'завершено' : 'на паузі' }</span>
                          }
                        </td>
                        <td className="text-right">
                          <Money value={ r.amount } currency={ r.currency ?? 'UAH' } type={ r.type } className="font-medium" />
                          {
                            r.frequency !== 'monthly' || r.interval !== 1
                              ? <span className="num block text-[12px] text-faint">≈ { formatMoney(toMinor(r.monthlyEquivalent), r.currency ?? 'UAH') } / міс</span>
                              : null
                          }
                        </td>
                        <td>
                          <div className="row-actions flex justify-end gap-0.5">
                            <IconButton label={ r.active ? 'Призупинити' : 'Відновити' } onClick={ () => toggle(r) }>
                              { r.active ? <Pause size={ 15 } /> : <Play size={ 15 } /> }
                            </IconButton>
                            <IconButton label="Редагувати" onClick={ () => setDialog({ open: true, rule: r }) }><Pencil size={ 15 } /></IconButton>
                            <IconButton label="Видалити" className="hover:text-expense" onClick={ () => setDeleting(r) }><Trash2 size={ 15 } /></IconButton>
                          </div>
                        </td>
                      </tr>
                    ))
                  }
                </tbody>
              </table>
            </div>
          )
        }
      </div>

      <RecurringDialog open={ dialog.open } rule={ dialog.rule } onClose={ () => setDialog({ open: false, rule: null }) } onSaved={ () => mutate() } />
      <ConfirmDialog
        open={ Boolean(deleting) }
        title="Видалити регулярний платіж?"
        message="Нові операції більше не створюватимуться. Уже створені залишаться в історії."
        confirmLabel="Видалити"
        onConfirm={ remove }
        onClose={ () => setDeleting(null) }
      />
    </>
  );
}
