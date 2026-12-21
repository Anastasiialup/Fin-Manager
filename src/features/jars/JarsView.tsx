'use client';

import { addMonths, formatDate, todayISO } from '@fin/shared/dates';
import { formatMoney, toMinor } from '@fin/shared/money';
import {
  ArrowDownToLine, ArrowUpFromLine, Lock, LockOpen, PiggyBank, Plus, Settings2,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import useSWR from 'swr';
import { AccountDialog, TransferDialog } from '../accounts/dialogs';
import type { AccountDto } from '../types';
import { Button, IconButton } from 'components/ui/Button';
import { Dialog } from 'components/ui/Dialog';
import { EmptyState, PageHeader, Skeleton } from 'components/ui/Panel';
import { api, ApiError, fetcher } from 'lib/api-client';
import { cn } from 'lib/cn';
import { notify } from 'lib/toast';

/** Скляна банка, що наповнюється відповідно до прогресу (хвиля анімована). */
function JarGlass({ progress, color, locked }: { progress: number | null; color: string; locked: boolean }) {
  const id = useId().replace(/:/g, '');
  const level = progress === null ? 0.35 : Math.max(0.04, Math.min(1, progress));
  const top = 30 + (1 - level) * 92; // рівень рідини в межах тіла банки (y 30…122)
  return (
    <svg viewBox="0 0 100 130" className="h-[120px] w-[92px] shrink-0" aria-hidden>
      <defs>
        <clipPath id={ `jar-${id}` }>
          <path d="M22 30 Q18 30 18 38 L18 112 Q18 124 30 124 L70 124 Q82 124 82 112 L82 38 Q82 30 78 30 Z" />
        </clipPath>
      </defs>
      <g clipPath={ `url(#jar-${id})` }>
        <rect x="0" y="0" width="100" height="130" fill="#f5f7f3" />
        <g className="jar-fill" style={ { transform: `translateY(${top}px)` } }>
          <path className="jar-wave" d="M-100 6 Q-75 0 -50 6 T0 6 T50 6 T100 6 T150 6 T200 6 V140 H-100 Z" fill={ color } opacity="0.9" />
          <path className="jar-wave jar-wave-slow" d="M-100 8 Q-75 2 -50 8 T0 8 T50 8 T100 8 T150 8 T200 8 V140 H-100 Z" fill={ color } opacity="0.45" />
        </g>
      </g>
      <path d="M22 30 Q18 30 18 38 L18 112 Q18 124 30 124 L70 124 Q82 124 82 112 L82 38 Q82 30 78 30 Z" fill="none" stroke="#16211b" strokeOpacity="0.25" strokeWidth="2" />
      <rect x="26" y="14" width="48" height="16" rx="4" fill={ locked ? '#16211b' : '#d8ddd6' } />
      <path d="M30 40 L30 100" stroke="#fff" strokeOpacity="0.6" strokeWidth="3" strokeLinecap="round" />
      {
        locked && (
          <g transform="translate(41 60)">
            <rect x="0" y="8" width="18" height="14" rx="3" fill="#16211b" />
            <path d="M4 8 V5 a5 5 0 0 1 10 0 V8" fill="none" stroke="#16211b" strokeWidth="2.5" />
          </g>
        )
      }
    </svg>
  );
}

function LockDialog({ jar, onClose, onSaved }: { jar: AccountDto | null; onClose: () => void; onSaved: () => void }) {
  const [mode, setMode] = useState<'date' | 'forever'>('date');
  const [until, setUntil] = useState(addMonths(todayISO(), 3));
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  useEffect(() => { setConfirm(false); setError(undefined); setMode('date'); setUntil(addMonths(todayISO(), 3)); }, [jar]);

  if (!jar) return null;
  const unlocking = jar.lockedNow;
  const early = unlocking && Boolean(jar.lockedUntil);

  async function submit() {
    if (!jar) return;
    setSaving(true);
    setError(undefined);
    try {
      await api(`/api/accounts/${jar.id}/lock`, {
        method: 'POST',
        body: unlocking
          ? { locked: false, confirmEarlyUnlock: confirm }
          : { locked: true, lockedUntil: mode === 'date' ? until : null },
      });
      notify.success(unlocking ? 'Скарбничку розблоковано' : 'Кошти заблоковано');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не вдалося змінити блокування');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onClose={ onClose }
      title={ unlocking ? `Розблокувати «${jar.name}»?` : `Заблокувати «${jar.name}»` }
      description={
        unlocking
          ? 'Після розблокування гроші можна буде знімати й витрачати.'
          : 'Заблоковані кошти не можна зняти чи витратити, лише поповнити. Вони не входять у суму «доступно».'
      }
      footer={
        (
          <>
            <Button variant="secondary" onClick={ onClose }>Скасувати</Button>
            <Button variant={ unlocking ? 'danger' : 'primary' } onClick={ submit } loading={ saving } disabled={ early && !confirm }>
              { unlocking ? 'Розблокувати' : 'Заблокувати' }
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-3 pb-4 text-sm">
        {
          !unlocking && (
            <>
              <label className="flex items-center gap-2">
                <input type="radio" name="lock-mode" className="accent-forest" checked={ mode === 'date' } onChange={ () => setMode('date') } />
              До дати
              </label>
              {
                mode === 'date' && (
                  <input type="date" className="control ml-6 w-auto" min={ todayISO() } value={ until } onChange={ (e) => setUntil(e.target.value) } aria-label="Дата розблокування" />
                )
              }
              <label className="flex items-center gap-2">
                <input type="radio" name="lock-mode" className="accent-forest" checked={ mode === 'forever' } onChange={ () => setMode('forever') } />
              Без дати, розблокую сама
              </label>
            </>
          )
        }
        {
          early && (
            <label className="flex items-start gap-2 rounded-lg bg-expense-soft p-3 text-expense">
              <input type="checkbox" className="mt-0.5 accent-expense" checked={ confirm } onChange={ (e) => setConfirm(e.target.checked) } />
            Розумію, що розблоковую раніше { formatDate(jar.lockedUntil!) }, і ці гроші перестануть бути недоторканими.
            </label>
          )
        }
        { error && <p className="text-expense">{ error }</p> }
      </div>
    </Dialog>
  );
}

export function JarsView() {
  const { data: all, mutate, isLoading } = useSWR<AccountDto[]>('/api/accounts', fetcher);
  const [settings, setSettings] = useState<{ open: boolean; jar: AccountDto | null }>({ open: false, jar: null });
  const [deposit, setDeposit] = useState<AccountDto | null>(null);
  const [withdraw, setWithdraw] = useState<AccountDto | null>(null);
  const [locking, setLocking] = useState<AccountDto | null>(null);

  const jars = (all ?? []).filter((a) => a.type === 'jar');
  const sourceName = (id: number | null) => all?.find((a) => a.id === id)?.name;
  const totalByCurrency = new Map<string, number>();
  jars.forEach((j) => totalByCurrency.set(j.currency, (totalByCurrency.get(j.currency) ?? 0) + toMinor(j.balance)));

  return (
    <>
      <PageHeader
        title="Скарбнички"
        description="Гроші, відкладені на мету. Скарбничку можна заблокувати до дати — тоді ці кошти недоторкані."
        actions={ <Button icon={ <Plus size={ 16 } /> } onClick={ () => setSettings({ open: true, jar: null }) }>Нова скарбничка</Button> }
      />

      {
        totalByCurrency.size > 0 && (
          <p className="mb-5 text-sm text-muted">
          Усього відкладено:{ ' ' }
            { [...totalByCurrency].map(([c, v]) => <span key={ c } className="num mr-3 font-medium text-ink">{ formatMoney(v, c) }</span>) }
          </p>
        )
      }

      { isLoading && <div className="grid gap-5 md:grid-cols-2">{ [0, 1].map((i) => <Skeleton key={ i } className="h-56" />) }</div> }

      {
        !isLoading && jars.length === 0 && (
          <div className="rounded-[var(--radius-panel)] border border-line bg-surface">
            <EmptyState
              icon={ <PiggyBank size={ 22 } /> }
              title="Заведіть першу скарбничку"
              text="Відкладайте на відпустку чи подушку безпеки. Можна ввімкнути заокруглення: кожна покупка з картки докидатиме дрібні в скарбничку."
              action={ <Button icon={ <Plus size={ 16 } /> } onClick={ () => setSettings({ open: true, jar: null }) }>Нова скарбничка</Button> }
            />
          </div>
        )
      }

      <ul className="grid gap-5 md:grid-cols-2">
        {
          jars.map((j, i) => (
            <li
              key={ j.id }
              className="rise flex gap-5 rounded-[var(--radius-panel)] border border-line bg-surface p-5"
              style={ { animationDelay: `${i * 70}ms` } }
            >
              <JarGlass progress={ j.progress } color={ j.color } locked={ j.lockedNow } />
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start gap-2">
                  <h2 className="min-w-0 flex-1 truncate font-display text-[17px] font-medium tracking-tight">{ j.name }</h2>
                  <IconButton label="Налаштування" onClick={ () => setSettings({ open: true, jar: j }) }><Settings2 size={ 16 } /></IconButton>
                </div>
                <p className="num mt-1 font-display text-[1.6rem] leading-none font-medium tracking-tight">{ formatMoney(toMinor(j.balance), j.currency) }</p>
                {
                  j.targetAmount && (
                    <p className="num mt-1 text-[13px] text-muted">
                  з { formatMoney(toMinor(j.targetAmount), j.currency, { compact: true }) }, { Math.round((j.progress ?? 0) * 100) }%
                    </p>
                  )
                }
                <div className="mt-3 flex flex-wrap gap-1.5 text-[12px]">
                  {
                    j.lockedNow && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-white">
                        <Lock size={ 11 } aria-hidden />
                        { j.lockedUntil ? `до ${formatDate(j.lockedUntil)}` : 'заблоковано' }
                      </span>
                    )
                  }
                  {
                    j.roundUpSourceId && (
                      <span className="rounded-full bg-ochre-soft px-2 py-0.5 text-ochre">
                    заокруглення з «{ sourceName(j.roundUpSourceId) }» до { j.roundUpStep }
                      </span>
                    )
                  }
                </div>
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  <Button size="sm" icon={ <ArrowDownToLine size={ 14 } /> } onClick={ () => setDeposit(j) }>Поповнити</Button>
                  <Button size="sm" variant="secondary" icon={ <ArrowUpFromLine size={ 14 } /> } onClick={ () => setWithdraw(j) } disabled={ j.lockedNow || toMinor(j.balance) <= 0 }>
                  Зняти
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={ j.lockedNow ? <LockOpen size={ 14 } /> : <Lock size={ 14 } /> }
                    onClick={ () => setLocking(j) }
                    className={ cn(j.lockedNow && 'text-ink') }
                  >
                    { j.lockedNow ? 'Розблокувати' : 'Заблокувати' }
                  </Button>
                </div>
              </div>
            </li>
          ))
        }
      </ul>

      <AccountDialog
        open={ settings.open }
        account={ settings.jar }
        jar
        accounts={ all }
        onClose={ () => setSettings({ open: false, jar: null }) }
        onSaved={ () => mutate() }
      />
      <TransferDialog
        open={ Boolean(deposit) }
        title={ `Поповнити «${deposit?.name ?? ''}»` }
        accounts={ all }
        fixedTo={ deposit ?? undefined }
        onClose={ () => setDeposit(null) }
        onSaved={ () => mutate() }
      />
      <TransferDialog
        open={ Boolean(withdraw) }
        title={ `Зняти з «${withdraw?.name ?? ''}»` }
        accounts={ all }
        fixedFrom={ withdraw ?? undefined }
        onClose={ () => setWithdraw(null) }
        onSaved={ () => mutate() }
      />
      <LockDialog jar={ locking } onClose={ () => setLocking(null) } onSaved={ () => mutate() } />
    </>
  );
}
