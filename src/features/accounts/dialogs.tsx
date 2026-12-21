'use client';

import { todayISO } from '@fin/shared/dates';
import { SUPPORTED_CURRENCIES } from '@fin/shared/money';
import { ArrowDown } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { AccountDto } from '../types';
import { ACCOUNT_META, AccountSelect } from './shared';
import { Button } from 'components/ui/Button';
import { Dialog } from 'components/ui/Dialog';
import { Field } from 'components/ui/Field';
import { api, ApiError } from 'lib/api-client';
import { cn } from 'lib/cn';
import { notify } from 'lib/toast';

export const ACCOUNT_SWATCHES = ['#1d4734', '#3f6b5a', '#5a7f6c', '#2563eb', '#7c3aed', '#db2777', '#b07a1e', '#7a5b2e', '#16211b'];

const money = (v: string) => v.replace(',', '.').replace(/\s/g, '');

type AccountForm = {
  name: string; type: AccountDto['type']; currency: string; color: string; openingBalance: string;
  targetAmount: string; roundUpSourceId: string; roundUpStep: string;
};

/** Створення та редагування рахунку або скарбнички. */
export function AccountDialog({
  open, account, jar, accounts, onClose, onSaved,
}: {
  open: boolean;
  account: AccountDto | null;
  jar?: boolean;
  accounts?: AccountDto[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<AccountForm>({
    name: '', type: 'card', currency: 'UAH', color: ACCOUNT_SWATCHES[0], openingBalance: '', targetAmount: '', roundUpSourceId: '', roundUpStep: '10',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(account ? {
      name: account.name,
      type: account.type,
      currency: account.currency,
      color: account.color,
      openingBalance: account.openingBalance === '0.00' ? '' : account.openingBalance,
      targetAmount: account.targetAmount ?? '',
      roundUpSourceId: account.roundUpSourceId ? String(account.roundUpSourceId) : '',
      roundUpStep: String(account.roundUpStep ?? 10),
    } : {
      name: '', type: jar ? 'jar' : 'card', currency: 'UAH', color: jar ? '#b07a1e' : ACCOUNT_SWATCHES[0], openingBalance: '', targetAmount: '', roundUpSourceId: '', roundUpStep: '10',
    });
  }, [open, account, jar]);

  const isJar = form.type === 'jar';
  const set = <K extends keyof AccountForm>(k: K, v: AccountForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    const body: Record<string, unknown> = {
      name: form.name,
      currency: form.currency,
      color: form.color,
      openingBalance: money(form.openingBalance) || '0',
    };
    if (!account) body.type = form.type;
    if (isJar) {
      body.targetAmount = money(form.targetAmount) || null;
      body.roundUpSourceId = form.roundUpSourceId ? Number(form.roundUpSourceId) : null;
      body.roundUpStep = Number(form.roundUpStep);
    }
    try {
      if (account) await api(`/api/accounts/${account.id}`, { method: 'PATCH', body });
      else await api('/api/accounts', { method: 'POST', body });
      notify.success(account ? 'Збережено' : isJar ? 'Скарбничку створено' : 'Рахунок створено');
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) setErrors(Object.keys(err.fieldErrors).length ? err.fieldErrors : { name: err.message });
    } finally {
      setSaving(false);
    }
  }

  const sources = (accounts ?? []).filter((a) => a.type !== 'jar' && !a.archived && a.currency === form.currency);

  return (
    <Dialog
      open={ open }
      onClose={ onClose }
      title={ account ? `Налаштування «${account.name}»` : isJar ? 'Нова скарбничка' : 'Новий рахунок' }
      footer={
        (
          <>
            <Button variant="secondary" onClick={ onClose }>Скасувати</Button>
            <Button type="submit" form="account-form" loading={ saving }>{ account ? 'Зберегти' : 'Створити' }</Button>
          </>
        )
      }
    >
      <form id="account-form" onSubmit={ submit } className="flex flex-col gap-4 pb-4">
        <Field label="Назва" error={ errors.name }>
          <input className="control" value={ form.name } onChange={ (e) => set('name', e.target.value) } placeholder={ isJar ? 'На відпустку' : 'Monobank Black' } required autoFocus />
        </Field>
        {
          !jar && !account && (
            <div role="radiogroup" aria-label="Тип рахунку" className="grid grid-cols-3 gap-2">
              {
                (['card', 'cash', 'deposit'] as const).map((t) => {
                  const Icon = ACCOUNT_META[t].icon;
                  return (
                    <button
                      key={ t }
                      type="button"
                      role="radio"
                      aria-checked={ form.type === t }
                      onClick={ () => set('type', t) }
                      className={
                        cn(
                          'flex flex-col items-center gap-1 rounded-lg border px-2 py-3 text-[13px] transition-colors',
                          form.type === t ? 'border-forest bg-mint-soft text-forest' : 'border-line text-muted hover:border-[#c3cac1]',
                        )
                      }
                    >
                      <Icon size={ 18 } aria-hidden />
                      { ACCOUNT_META[t].label }
                    </button>
                  );
                })
              }
            </div>
          )
        }
        <div className="grid grid-cols-[7rem_1fr] gap-3">
          <Field label="Валюта" error={ errors.currency }>
            <select className="control" value={ form.currency } onChange={ (e) => set('currency', e.target.value) } disabled={ Boolean(account && account.activity > 0) }>
              { SUPPORTED_CURRENCIES.map((c) => <option key={ c }>{ c }</option>) }
            </select>
          </Field>
          {
            isJar ? (
              <Field label="Мета (необовʼязково)" error={ errors.targetAmount }>
                <input className="control num" inputMode="decimal" value={ form.targetAmount } onChange={ (e) => set('targetAmount', e.target.value) } placeholder="20 000" />
              </Field>
            ) : (
              <Field label="Початковий залишок" hint="Скільки грошей на рахунку зараз" error={ errors.openingBalance }>
                <input className="control num" inputMode="decimal" value={ form.openingBalance } onChange={ (e) => set('openingBalance', e.target.value) } placeholder="0,00" />
              </Field>
            )
          }
        </div>
        {
          isJar && (
            <fieldset className="rounded-lg bg-sunken p-3">
              <legend className="sr-only">Заокруглення</legend>
              <p className="text-sm font-medium">Заокруглення витрат</p>
              <p className="mb-3 text-[13px] text-muted">Витрата 47,30 ₴ з обраного рахунку округлиться до 50 ₴, а різниця 2,70 ₴ піде в скарбничку.</p>
              <div className="grid grid-cols-[1fr_7rem] gap-3">
                <Field label="З рахунку" error={ errors.roundUpSourceId }>
                  <select className="control" value={ form.roundUpSourceId } onChange={ (e) => set('roundUpSourceId', e.target.value) }>
                    <option value="">Вимкнено</option>
                    { sources.filter((a) => a.id !== account?.id).map((a) => <option key={ a.id } value={ a.id }>{ a.name }</option>) }
                  </select>
                </Field>
                <Field label="До">
                  <select className="control" value={ form.roundUpStep } onChange={ (e) => set('roundUpStep', e.target.value) } disabled={ !form.roundUpSourceId }>
                    { ['10', '50', '100'].map((v) => <option key={ v } value={ v }>{ v } { form.currency === 'UAH' ? '₴' : form.currency }</option>) }
                  </select>
                </Field>
              </div>
            </fieldset>
          )
        }
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium">Колір</legend>
          <div className="flex flex-wrap gap-2">
            {
              ACCOUNT_SWATCHES.map((c) => (
                <button
                  key={ c }
                  type="button"
                  aria-label={ `Колір ${c}` }
                  aria-pressed={ form.color === c }
                  onClick={ () => set('color', c) }
                  className={ cn('h-7 w-7 rounded-full ring-offset-2 transition', form.color === c && 'ring-2 ring-ink') }
                  style={ { background: c } }
                />
              ))
            }
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}

/** Переказ між рахунками; для скарбнички один з кінців можна зафіксувати. */
export function TransferDialog({
  open, accounts, fixedFrom, fixedTo, title = 'Переказ між рахунками', onClose, onSaved,
}: {
  open: boolean;
  accounts?: AccountDto[];
  fixedFrom?: AccountDto;
  fixedTo?: AccountDto;
  title?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const first = (accounts ?? []).find((a) => !a.archived && a.type !== 'jar' && a.id !== fixedTo?.id);
    setFrom(String(fixedFrom?.id ?? first?.id ?? ''));
    const firstTarget = (accounts ?? []).find((a) => !a.archived && a.type !== 'jar' && a.id !== fixedFrom?.id);
    setTo(String(fixedTo?.id ?? (fixedFrom ? firstTarget?.id ?? '' : '')));
    setAmount('');
    setNote('');
    setDate(todayISO());
    setError(undefined);
  }, [open, accounts, fixedFrom, fixedTo]);

  const fromAcc = accounts?.find((a) => String(a.id) === from);
  const toAcc = accounts?.find((a) => String(a.id) === to);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      await api('/api/transfers', {
        method: 'POST',
        body: {
          fromAccountId: Number(from), toAccountId: Number(to), amount: money(amount), occurredOn: date, note: note || null,
        },
      });
      notify.success('Переказ виконано');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? (err.fieldErrors.amount ?? err.message) : 'Не вдалося виконати переказ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={ open }
      onClose={ onClose }
      title={ title }
      footer={
        (
          <>
            <Button variant="secondary" onClick={ onClose }>Скасувати</Button>
            <Button type="submit" form="transfer-form" loading={ saving } disabled={ !from || !to }>Переказати</Button>
          </>
        )
      }
    >
      <form id="transfer-form" onSubmit={ submit } className="flex flex-col gap-3 pb-4">
        <Field label="Звідки">
          {
            fixedFrom
              ? <input className="control bg-sunken" value={ fixedFrom.name } readOnly />
              : <AccountSelect accounts={ accounts } value={ from } onChange={ setFrom } filter={ (a) => String(a.id) !== to } />
          }
        </Field>
        <div className="flex justify-center text-faint" aria-hidden><ArrowDown size={ 18 } /></div>
        <Field label="Куди">
          {
            fixedTo
              ? <input className="control bg-sunken" value={ fixedTo.name } readOnly />
              : <AccountSelect accounts={ accounts } value={ to } onChange={ setTo } filter={ (a) => String(a.id) !== from } placeholder="Оберіть отримувача" />
          }
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={ `Сума${fromAcc ? `, ${fromAcc.currency}` : ''}` } error={ error }>
            <input className="control num text-lg" inputMode="decimal" value={ amount } onChange={ (e) => setAmount(e.target.value) } required autoFocus />
          </Field>
          <Field label="Дата">
            <input type="date" className="control" value={ date } onChange={ (e) => setDate(e.target.value) } />
          </Field>
        </div>
        {
          fromAcc && toAcc && fromAcc.currency !== toAcc.currency && (
            <p className="rounded-lg bg-ochre-soft px-3 py-2 text-[13px] text-ochre">
            Суму буде конвертовано з { fromAcc.currency } в { toAcc.currency } за поточним курсом.
            </p>
          )
        }
        <Field label="Коментар" hint="Необовʼязково">
          <input className="control" value={ note } onChange={ (e) => setNote(e.target.value) } maxLength={ 255 } />
        </Field>
      </form>
    </Dialog>
  );
}
