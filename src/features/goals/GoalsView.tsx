'use client';

import { formatDate } from '@fin/shared/dates';
import { SUPPORTED_CURRENCIES, formatMoney, toMinor } from '@fin/shared/money';
import {
  CalendarDays, Check, ImagePlus, Pencil, PiggyBank, Plus, Target, Trash2, Undo2,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { AccountSelect, useAccounts } from '../accounts/shared';
import type { ContributionDto, GoalDto } from '../types';
import { Button, IconButton } from 'components/ui/Button';
import { ConfirmDialog, Dialog } from 'components/ui/Dialog';
import { Field } from 'components/ui/Field';
import { Money, Progress } from 'components/ui/Money';
import { EmptyState, PageHeader, Skeleton } from 'components/ui/Panel';
import { api, ApiError, fetcher, uploadImage } from 'lib/api-client';
import { cn } from 'lib/cn';
import { notify } from 'lib/toast';

const PALETTE = ['#1d4734', '#b07a1e', '#275c44', '#7a5b2e', '#3f6b5a'];

function GoalCover({ goal }: { goal: GoalDto }) {
  if (goal.photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={ goal.photo } alt="" className="h-full w-full object-cover" />;
  }
  const color = PALETTE[goal.id % PALETTE.length];
  return (
    <div className="flex h-full w-full items-center justify-center" style={ { background: color } }>
      <span className="font-display text-4xl font-semibold text-white/85">{ goal.name.slice(0, 1).toUpperCase() }</span>
    </div>
  );
}

type GoalForm = {
  name: string; description: string; price: string; currency: string; targetDate: string; photo: string | null; jarAccountId: string;
};

function GoalDialog({ open, goal, onClose, onSaved }: { open: boolean; goal: GoalDto | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<GoalForm>({
    name: '', description: '', price: '', currency: 'UAH', targetDate: '', photo: null, jarAccountId: '',
  });
  const { data: accounts } = useAccounts();
  const jars = (accounts ?? []).filter((a) => a.type === 'jar');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(goal ? {
      name: goal.name,
      description: goal.description ?? '',
      price: goal.price,
      currency: goal.currency,
      targetDate: goal.targetDate ?? '',
      photo: goal.photo,
      jarAccountId: goal.jarAccountId ? String(goal.jarAccountId) : '',
    } : {
      name: '', description: '', price: '', currency: 'UAH', targetDate: '', photo: null, jarAccountId: '',
    });
  }, [open, goal]);

  async function onFile(file?: File) {
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImage(file, 'goal');
      setForm((f) => ({ ...f, photo: url }));
    } catch (err) {
      notify.error(err);
    } finally {
      setUploading(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    const body = {
      name: form.name,
      description: form.description || null,
      price: form.price.replace(',', '.').replace(/\s/g, ''),
      currency: form.currency,
      targetDate: form.targetDate || null,
      photo: form.photo,
      jarAccountId: form.jarAccountId ? Number(form.jarAccountId) : null,
    };
    try {
      if (goal) await api(`/api/goals/${goal.id}`, { method: 'PATCH', body });
      else await api('/api/goals', { method: 'POST', body });
      notify.success(goal ? 'Ціль оновлено' : 'Ціль створено');
      onSaved();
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
      title={ goal ? 'Редагувати ціль' : 'Нова ціль' }
      footer={
        (
          <>
            <Button variant="secondary" onClick={ onClose }>Скасувати</Button>
            <Button type="submit" form="goal-form" loading={ saving } disabled={ uploading }>Зберегти</Button>
          </>
        )
      }
    >
      <form id="goal-form" onSubmit={ submit } className="flex flex-col gap-4 pb-4">
        <Field label="Назва" error={ errors.name }>
          <input className="control" value={ form.name } onChange={ (e) => setForm({ ...form, name: e.target.value }) } placeholder="Подушка безпеки" required autoFocus />
        </Field>
        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <Field label="Потрібна сума" error={ errors.price }>
            <input className="control num" inputMode="decimal" value={ form.price } onChange={ (e) => setForm({ ...form, price: e.target.value }) } required />
          </Field>
          <Field label="Валюта">
            <select className="control" value={ form.currency } onChange={ (e) => setForm({ ...form, currency: e.target.value }) }>
              { SUPPORTED_CURRENCIES.map((c) => <option key={ c }>{ c }</option>) }
            </select>
          </Field>
        </div>
        <Field
          label="Збирати в скарбничці"
          hint={ form.jarAccountId ? 'Прогрес = баланс скарбнички, поповнення — переказом з рахунку' : 'Без скарбнички внески просто записуються в ціль' }
        >
          <select className="control" value={ form.jarAccountId } onChange={ (e) => setForm({ ...form, jarAccountId: e.target.value }) }>
            <option value="">Без скарбнички</option>
            { jars.map((j) => <option key={ j.id } value={ j.id }>{ j.name } ({ j.currency })</option>) }
          </select>
        </Field>
        <Field label="Бажана дата" hint="Необовʼязково" error={ errors.targetDate }>
          <input type="date" className="control" value={ form.targetDate } onChange={ (e) => setForm({ ...form, targetDate: e.target.value }) } />
        </Field>
        <Field label="Опис" error={ errors.description }>
          <textarea className="control" value={ form.description } onChange={ (e) => setForm({ ...form, description: e.target.value }) } rows={ 2 } />
        </Field>
        <div className="flex items-center gap-3">
          <div className="h-14 w-20 overflow-hidden rounded-md bg-sunken">
            { /* eslint-disable-next-line @next/next/no-img-element */ }
            { form.photo && <img src={ form.photo } alt="" className="h-full w-full object-cover" /> }
          </div>
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-line px-3 text-[13px] font-medium hover:bg-sunken">
            <ImagePlus size={ 15 } aria-hidden />
            { uploading ? 'Завантаження…' : form.photo ? 'Змінити фото' : 'Додати фото' }
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={ (e) => onFile(e.target.files?.[0]) } />
          </label>
          { form.photo && <Button variant="ghost" size="sm" onClick={ () => setForm({ ...form, photo: null }) }>Прибрати</Button> }
        </div>
      </form>
    </Dialog>
  );
}

function ContributeDialog({ goal, onClose, onSaved }: { goal: GoalDto | null; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState('');
  const [withdraw, setWithdraw] = useState(false);
  const [note, setNote] = useState('');
  const [fromAccount, setFromAccount] = useState('');
  const { data: accounts } = useAccounts();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const { data: history } = useSWR<ContributionDto[]>(goal ? `/api/goals/${goal.id}/contributions` : null, fetcher);

  useEffect(() => {
    setAmount(''); setNote(''); setWithdraw(false); setError(undefined);
    setFromAccount(String(accounts?.find((a) => a.type !== 'jar' && a.currency === goal?.currency)?.id ?? ''));
  }, [goal, accounts]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!goal) return;
    setSaving(true);
    try {
      const value = amount.replace(',', '.').replace(/\s/g, '');
      const updated = await api<GoalDto>(`/api/goals/${goal.id}/contributions`, {
        method: 'POST',
        body: {
          amount: withdraw ? `-${value}` : value,
          note: note || null,
          fromAccountId: goal.jarAccountId && fromAccount ? Number(fromAccount) : undefined,
        },
      });
      notify.success(updated.status === 'achieved' && goal.status !== 'achieved' ? `Ціль «${goal.name}» досягнута!` : 'Збережено');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? (err.fieldErrors.amount ?? err.message) : 'Не вдалося зберегти');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={ Boolean(goal) }
      onClose={ onClose }
      title={ goal ? `Поповнити «${goal.name}»` : '' }
      description={
        goal && (
          <>
          Накопичено <Money value={ goal.saved } currency={ goal.currency } /> з <Money value={ goal.price } currency={ goal.currency } />
          </>
        )
      }
      footer={
        (
          <>
            <Button variant="secondary" onClick={ onClose }>Скасувати</Button>
            <Button type="submit" form="contrib-form" loading={ saving }>{ withdraw ? 'Зняти' : 'Поповнити' }</Button>
          </>
        )
      }
    >
      <form id="contrib-form" onSubmit={ submit } className="flex flex-col gap-4 pb-4">
        <div role="radiogroup" aria-label="Дія" className="grid grid-cols-2 gap-1 rounded-lg bg-sunken p-1">
          {
            [[false, 'Поповнити'], [true, 'Зняти']].map(([v, l]) => (
              <button
                key={ String(v) }
                type="button"
                role="radio"
                aria-checked={ withdraw === v }
                onClick={ () => setWithdraw(v as boolean) }
                className={ cn('h-9 rounded-md text-sm font-medium', withdraw === v ? 'bg-surface shadow-sm' : 'text-muted') }
              >
                { l as string }
              </button>
            ))
          }
        </div>
        <Field label={ `Сума, ${goal?.currency ?? ''}` } error={ error }>
          <input className="control num text-lg" inputMode="decimal" value={ amount } onChange={ (e) => setAmount(e.target.value) } required autoFocus />
        </Field>
        {
          goal?.jarAccountId && (
            <Field label={ withdraw ? 'Повернути на рахунок' : 'З рахунку' } hint={ `Гроші буде переказано ${withdraw ? 'зі' : 'в'} скарбничк${withdraw ? 'и' : 'у'} «${goal.jarName}»` }>
              <AccountSelect accounts={ accounts } value={ fromAccount } onChange={ setFromAccount } filter={ (a) => a.type !== 'jar' } />
            </Field>
          )
        }
        <Field label="Коментар" hint="Необовʼязково">
          <input className="control" value={ note } onChange={ (e) => setNote(e.target.value) } maxLength={ 255 } />
        </Field>
        {
          history && history.length > 0 && (
            <div>
              <p className="mb-1 text-[13px] font-medium">Історія</p>
              <ul className="max-h-40 divide-y divide-line-soft overflow-auto text-[13px]">
                {
                  history.map((h) => (
                    <li key={ h.id } className="flex justify-between gap-3 py-1.5">
                      <span className="text-muted">{ formatDate(h.createdAt.slice(0, 10)) }{ h.note ? `, ${h.note}` : '' }</span>
                      <Money value={ h.amount } currency={ goal!.currency } type={ toMinor(h.amount) >= 0 ? 'income' : 'expense' } />
                    </li>
                  ))
                }
              </ul>
            </div>
          )
        }
      </form>
    </Dialog>
  );
}

export function GoalsView() {
  const { data: goals, mutate, isLoading } = useSWR<GoalDto[]>('/api/goals', fetcher);
  const [dialog, setDialog] = useState<{ open: boolean; goal: GoalDto | null }>({ open: false, goal: null });
  const [contributing, setContributing] = useState<GoalDto | null>(null);
  const [deleting, setDeleting] = useState<GoalDto | null>(null);

  const active = goals?.filter((g) => g.status !== 'achieved') ?? [];
  const done = goals?.filter((g) => g.status === 'achieved') ?? [];

  async function setStatus(goal: GoalDto, status: GoalDto['status']) {
    try {
      await api(`/api/goals/${goal.id}`, { method: 'PATCH', body: { status } });
      notify.success(status === 'achieved' ? 'Ціль позначено досягнутою' : 'Ціль повернуто в роботу');
      mutate();
    } catch (err) {
      notify.error(err);
    }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await api(`/api/goals/${deleting.id}`, { method: 'DELETE' });
      notify.success('Ціль видалено');
      setDeleting(null);
      mutate();
    } catch (err) {
      notify.error(err);
    }
  }

  return (
    <>
      <PageHeader
        title="Цілі"
        description="На що ви збираєте. Поповнюйте ціль, коли відкладаєте гроші, і стежте, скільки лишилось."
        actions={ <Button icon={ <Plus size={ 16 } /> } onClick={ () => setDialog({ open: true, goal: null }) }>Нова ціль</Button> }
      />

      { isLoading && <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{ [0, 1, 2].map((i) => <Skeleton key={ i } className="h-72" />) }</div> }

      {
        goals?.length === 0 && (
          <div className="rounded-[var(--radius-panel)] border border-line bg-surface">
            <EmptyState
              icon={ <Target size={ 22 } /> }
              title="Поставте першу ціль"
              text="Ноутбук, відпустка чи фінансова подушка на три місяці витрат — ціль із сумою допомагає відкладати регулярно."
              action={ <Button icon={ <Plus size={ 16 } /> } onClick={ () => setDialog({ open: true, goal: null }) }>Нова ціль</Button> }
            />
          </div>
        )
      }

      {
        active.length > 0 && (
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {
              active.map((g) => {
                const remaining = toMinor(g.price) - toMinor(g.saved);
                return (
                  <li key={ g.id } className="flex flex-col overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface">
                    <div className="h-36"><GoalCover goal={ g } /></div>
                    <div className="flex flex-1 flex-col gap-3 p-5">
                      <div>
                        <h2 className="font-display text-[17px] font-medium tracking-tight">{ g.name }</h2>
                        { g.description && <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{ g.description }</p> }
                        {
                          g.jarName && (
                            <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-ochre-soft px-2 py-0.5 text-[12px] text-ochre">
                              <PiggyBank size={ 12 } aria-hidden /> у скарбничці «{ g.jarName }»{ g.jarLocked ? ', заблоковано' : '' }
                            </p>
                          )
                        }
                      </div>
                      <div>
                        <div className="mb-1.5 flex items-baseline justify-between">
                          <Money value={ g.saved } currency={ g.currency } className="font-display text-xl font-medium" />
                          <span className="num text-[13px] text-muted">{ Math.round(g.progress * 100) }%</span>
                        </div>
                        <Progress value={ g.progress } tone="ochre" label={ `Прогрес цілі ${g.name}` } />
                        <p className="mt-1.5 text-[13px] text-muted">
                      Залишилось <span className="num">{ formatMoney(Math.max(0, remaining), g.currency) }</span> з <span className="num">{ formatMoney(toMinor(g.price), g.currency) }</span>
                        </p>
                      </div>
                      {
                        g.targetDate && (
                          <p className="flex items-center gap-1.5 text-[13px] text-muted">
                            <CalendarDays size={ 14 } aria-hidden /> До { formatDate(g.targetDate) }
                          </p>
                        )
                      }
                      <div className="mt-auto flex items-center gap-1 pt-1">
                        <Button size="sm" onClick={ () => setContributing(g) }>Поповнити</Button>
                        <span className="flex-1" />
                        <IconButton label="Позначити досягнутою" onClick={ () => setStatus(g, 'achieved') }><Check size={ 16 } /></IconButton>
                        <IconButton label="Редагувати" onClick={ () => setDialog({ open: true, goal: g }) }><Pencil size={ 15 } /></IconButton>
                        <IconButton label="Видалити" className="hover:text-expense" onClick={ () => setDeleting(g) }><Trash2 size={ 15 } /></IconButton>
                      </div>
                    </div>
                  </li>
                );
              })
            }
          </ul>
        )
      }

      {
        done.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-3 text-[15px] font-semibold">Досягнуті</h2>
            <ul className="divide-y divide-line-soft rounded-[var(--radius-panel)] border border-line bg-surface">
              {
                done.map((g) => (
                  <li key={ g.id } className="flex items-center gap-4 px-5 py-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-income-soft text-income"><Check size={ 16 } aria-hidden /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{ g.name }</p>
                      <p className="text-[12px] text-muted">{ g.achievedAt && `Досягнуто ${formatDate(g.achievedAt.slice(0, 10))}` }</p>
                    </div>
                    <Money value={ g.price } currency={ g.currency } className="text-muted" />
                    <IconButton label="Повернути в роботу" onClick={ () => setStatus(g, 'not_completed') }><Undo2 size={ 15 } /></IconButton>
                    <IconButton label="Видалити" className="hover:text-expense" onClick={ () => setDeleting(g) }><Trash2 size={ 15 } /></IconButton>
                  </li>
                ))
              }
            </ul>
          </section>
        )
      }

      <GoalDialog
        open={ dialog.open }
        goal={ dialog.goal }
        onClose={ () => setDialog({ open: false, goal: null }) }
        onSaved={ () => mutate() }
      />
      <ContributeDialog goal={ contributing } onClose={ () => setContributing(null) } onSaved={ () => mutate() } />
      <ConfirmDialog
        open={ Boolean(deleting) }
        title="Видалити ціль?"
        message={ `Ціль «${deleting?.name}» та історію її поповнень буде видалено.` }
        confirmLabel="Видалити"
        onConfirm={ remove }
        onClose={ () => setDeleting(null) }
      />
    </>
  );
}
