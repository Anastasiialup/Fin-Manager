'use client';

import { todayISO } from '@fin/shared/dates';
import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { AccountSelect, useAccounts } from '../accounts/shared';
import type { CategoryDto, TransactionDto } from '../types';
import { Button } from 'components/ui/Button';
import { Dialog } from 'components/ui/Dialog';
import { Field } from 'components/ui/Field';
import { api, ApiError, fetcher } from 'lib/api-client';
import { cn } from 'lib/cn';
import { notify } from 'lib/toast';

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: (tx: TransactionDto) => void;
  initial?: TransactionDto | null;
  defaultCurrency?: string;
};

type FormState = {
  type: 'income' | 'expense';
  amount: string;
  accountId: string;
  occurredOn: string;
  categoryId: string;
  description: string;
};

const empty = (accountId: string): FormState => ({
  type: 'expense', amount: '', accountId, occurredOn: todayISO(), categoryId: '', description: '',
});

/**
 * Форма операції. Замість полів «Місяць» (вільний текст) і «Рік» з v1 — звичайна дата,
 * валюта обирається зі списку, а категорії фільтруються за типом операції.
 */
export function TransactionDialog({
  open, onClose, onSaved, initial, defaultCurrency = 'UAH',
}: Props) {
  const { data: categories } = useSWR<CategoryDto[]>(open ? '/api/categories' : null, fetcher);
  const { data: accounts } = useAccounts();
  const defaultAccount = String(
    (accounts ?? []).find((a) => !a.archived && a.type !== 'jar' && a.currency === defaultCurrency)?.id
    ?? (accounts ?? []).find((a) => !a.archived)?.id ?? '',
  );
  const [form, setForm] = useState<FormState>(empty(defaultAccount));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(initial ? {
      type: initial.type,
      amount: initial.amount,
      accountId: String(initial.accountId),
      occurredOn: initial.occurredOn,
      categoryId: initial.categoryId ? String(initial.categoryId) : '',
      description: initial.description ?? '',
    } : empty(defaultAccount));
  }, [open, initial, defaultAccount]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const options = (categories ?? []).filter((c) => c.type === form.type);
  const selected = accounts?.find((a) => String(a.id) === form.accountId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    const body = {
      type: form.type,
      amount: form.amount.replace(',', '.').replace(/\s/g, ''),
      accountId: Number(form.accountId),
      occurredOn: form.occurredOn,
      categoryId: form.categoryId ? Number(form.categoryId) : null,
      description: form.description.trim() || null,
    };
    try {
      const saved = initial
        ? await api<TransactionDto>(`/api/transactions/${initial.id}`, { method: 'PATCH', body })
        : await api<TransactionDto>('/api/transactions', { method: 'POST', body });
      notify.success(initial ? 'Операцію оновлено' : 'Операцію додано');
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else notify.error(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={ open }
      onClose={ onClose }
      title={ initial ? 'Редагувати операцію' : 'Нова операція' }
      footer={
        (
          <>
            <Button variant="secondary" onClick={ onClose }>Скасувати</Button>
            <Button type="submit" form="tx-form" loading={ saving }>{ initial ? 'Зберегти' : 'Додати' }</Button>
          </>
        )
      }
    >
      <form id="tx-form" onSubmit={ submit } className="flex flex-col gap-4 pb-4" noValidate>
        <div role="radiogroup" aria-label="Тип операції" className="grid grid-cols-2 gap-1 rounded-lg bg-sunken p-1">
          {
            (['expense', 'income'] as const).map((t) => (
              <button
                key={ t }
                type="button"
                role="radio"
                aria-checked={ form.type === t }
                onClick={ () => setForm((f) => ({ ...f, type: t, categoryId: '' })) }
                className={
                  cn(
                    'h-9 rounded-md text-sm font-medium transition-colors',
                    form.type === t
                      ? cn('bg-surface shadow-sm', t === 'income' ? 'text-income' : 'text-expense')
                      : 'text-muted hover:text-ink',
                  )
                }
              >
                { t === 'expense' ? 'Витрата' : 'Дохід' }
              </button>
            ))
          }
        </div>

        <div className="grid gap-3 sm:grid-cols-[1fr_1.2fr]">
          <Field label={ `Сума${selected ? `, ${selected.currency}` : ''}` } error={ errors.amount }>
            <input
              className="control num text-lg"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={ form.amount }
              onChange={ (e) => set('amount', e.target.value) }
              required
              autoFocus
            />
          </Field>
          <Field label="Рахунок" error={ errors.accountId }>
            <AccountSelect
              accounts={ accounts }
              value={ form.accountId }
              onChange={ (v) => set('accountId', v) }
              filter={ (a) => form.type === 'income' || !a.lockedNow }
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Дата" error={ errors.occurredOn }>
            <input type="date" className="control" value={ form.occurredOn } onChange={ (e) => set('occurredOn', e.target.value) } required />
          </Field>
          <Field label="Категорія" error={ errors.categoryId }>
            <select className="control" value={ form.categoryId } onChange={ (e) => set('categoryId', e.target.value) }>
              <option value="">Без категорії</option>
              { options.map((c) => <option key={ c.id } value={ c.id }>{ c.name }</option>) }
            </select>
          </Field>
        </div>

        <Field label="Коментар" error={ errors.description }>
          <input
            className="control"
            maxLength={ 500 }
            placeholder="Наприклад, продукти на тиждень"
            value={ form.description }
            onChange={ (e) => set('description', e.target.value) }
          />
        </Field>
      </form>
    </Dialog>
  );
}
