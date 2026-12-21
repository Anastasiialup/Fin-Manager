'use client';

import { formatDate, todayISO } from '@fin/shared/dates';
import { CheckCircle2, FileSpreadsheet, KeyRound, Sparkles, Upload } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { AccountSelect, useAccounts } from '../accounts/shared';
import type { CategoryDto, MonobankAccount, PreviewRow } from '../types';
import { Button } from 'components/ui/Button';
import { Field } from 'components/ui/Field';
import { Money } from 'components/ui/Money';
import { PageHeader, Panel } from 'components/ui/Panel';
import { api, ApiError, fetcher } from 'lib/api-client';
import { cn } from 'lib/cn';
import { notify } from 'lib/toast';

type Source = 'monobank' | 'csv';
type Preview = { rows: PreviewRow[]; currency: string };

/** Приват24 зберігає CSV у Windows-1251: якщо UTF-8 дає «�», перечитуємо в 1251. */
async function readText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buf);
  return utf8.includes('\uFFFD') ? new TextDecoder('windows-1251').decode(buf) : utf8;
}

function PreviewTable({
  preview, source, accountId, onDone,
}: { preview: Preview; source: Source; accountId: string; onDone: () => void }) {
  const { data: categories } = useSWR<CategoryDto[]>('/api/categories', fetcher);
  const [rows, setRows] = useState(preview.rows);
  const [selected, setSelected] = useState(() => new Set(preview.rows.filter((r) => !r.duplicate).map((r) => r.externalId)));
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ created: number; skipped: number } | null>(null);

  const fresh = rows.filter((r) => !r.duplicate);
  const allChecked = fresh.length > 0 && fresh.every((r) => selected.has(r.externalId));
  const toggle = (id: string) => setSelected((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  async function commit() {
    setSaving(true);
    try {
      const res = await api<{ created: number; skipped: number }>('/api/import/commit', {
        method: 'POST',
        body: {
          accountId: Number(accountId),
          source,
          rows: rows.filter((r) => selected.has(r.externalId)).map((r) => ({
            externalId: r.externalId, occurredOn: r.occurredOn, type: r.type, amount: r.amount, description: r.description, categoryId: r.categoryId,
          })),
        },
      });
      setResult(res);
      notify.success(`Імпортовано операцій: ${res.created}`);
    } catch (err) {
      notify.error(err);
    } finally {
      setSaving(false);
    }
  }

  if (result) {
    return (
      <Panel>
        <div className="flex flex-col items-center py-8 text-center">
          <CheckCircle2 size={ 40 } className="text-income" aria-hidden />
          <p className="mt-3 font-display text-xl font-medium">Імпортовано { result.created } операцій</p>
          { result.skipped > 0 && <p className="mt-1 text-sm text-muted">Пропущено дублікатів: { result.skipped }</p> }
          <div className="mt-5 flex gap-2">
            <Link href="/transactions" className="inline-flex h-10 items-center rounded-[var(--radius-control)] bg-forest px-4 text-sm font-medium text-white hover:bg-forest-600">До операцій</Link>
            <Button variant="secondary" onClick={ onDone }>Імпортувати ще</Button>
          </div>
        </div>
      </Panel>
    );
  }

  const recognized = rows.filter((r) => r.categoryId).length;

  return (
    <Panel
      title={ `Знайдено ${rows.length} операцій` }
      description={ `Категорію визначено для ${recognized} з ${rows.length}. Перевірте й за потреби змініть.` }
      actions={ <Button onClick={ commit } loading={ saving } disabled={ selected.size === 0 }>Імпортувати { selected.size }</Button> }
      flush
    >
      <div className="max-h-[60vh] overflow-auto">
        <table className="data-table text-[14px]">
          <thead>
            <tr>
              <th className="w-10">
                <input
                  type="checkbox"
                  className="accent-forest"
                  aria-label="Обрати всі"
                  checked={ allChecked }
                  onChange={ () => setSelected(allChecked ? new Set() : new Set(fresh.map((r) => r.externalId))) }
                />
              </th>
              <th>Дата</th>
              <th>Опис</th>
              <th>Категорія</th>
              <th className="text-right">Сума</th>
            </tr>
          </thead>
          <tbody>
            {
              rows.map((r) => (
                <tr key={ r.externalId } className={ cn(r.duplicate && 'opacity-50') }>
                  <td>
                    <input
                      type="checkbox"
                      className="accent-forest"
                      aria-label={ `Імпортувати ${r.description}` }
                      checked={ selected.has(r.externalId) }
                      disabled={ r.duplicate }
                      onChange={ () => toggle(r.externalId) }
                    />
                  </td>
                  <td className="num whitespace-nowrap text-muted">{ formatDate(r.occurredOn) }</td>
                  <td className="max-w-[20rem]">
                    <span className="line-clamp-1">{ r.description }</span>
                    { r.duplicate && <span className="text-[12px] text-ochre">уже імпортовано</span> }
                  </td>
                  <td className="min-w-[12rem]">
                    <select
                      className="control h-8 text-[13px]"
                      aria-label={ `Категорія для ${r.description}` }
                      value={ r.categoryId ?? '' }
                      disabled={ r.duplicate }
                      onChange={
                        (e) => setRows((list) => list.map((x) => (x.externalId === r.externalId
                          ? { ...x, categoryId: e.target.value ? Number(e.target.value) : null, reason: null } : x)))
                      }
                    >
                      <option value="">Без категорії</option>
                      { (categories ?? []).filter((c) => c.type === r.type).map((c) => <option key={ c.id } value={ c.id }>{ c.name }</option>) }
                    </select>
                    {
                      r.reason && (
                        <span className="mt-0.5 flex items-center gap-1 text-[11px] text-faint">
                          <Sparkles size={ 11 } aria-hidden /> { r.reason }
                        </span>
                      )
                    }
                  </td>
                  <td className="text-right"><Money value={ r.amount } currency={ preview.currency } type={ r.type } className="font-medium" /></td>
                </tr>
              ))
            }
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export function ImportView() {
  const { data: accounts } = useAccounts();
  const [source, setSource] = useState<Source>('monobank');
  const [accountId, setAccountId] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);

  // Monobank
  const [token, setToken] = useState('');
  const [monoAccounts, setMonoAccounts] = useState<MonobankAccount[] | null>(null);
  const [monoAccount, setMonoAccount] = useState('');
  const [from, setFrom] = useState(`${todayISO().slice(0, 8)}01`);
  const [to, setTo] = useState(todayISO());
  // CSV
  const [file, setFile] = useState<File | null>(null);

  const selectedMono = monoAccounts?.find((a) => a.id === monoAccount);
  const targetAccounts = useMemo(
    () => (accounts ?? []).filter((a) => a.type !== 'jar' && (!selectedMono || a.currency === selectedMono.currency)),
    [accounts, selectedMono],
  );

  const reset = () => { setPreview(null); setError(undefined); };

  async function connectMonobank(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(undefined);
    try {
      const list = await api<MonobankAccount[]>('/api/import/monobank/accounts', { method: 'POST', body: { token } });
      setMonoAccounts(list);
      setMonoAccount(list[0]?.id ?? '');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не вдалося підключитися');
    } finally {
      setLoading(false);
    }
  }

  async function loadPreview(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(undefined);
    try {
      if (source === 'monobank') {
        setPreview(await api<Preview>('/api/import/monobank/preview', {
          method: 'POST', body: { token, monoAccountId: monoAccount, from, to, accountId: Number(accountId) },
        }));
      } else if (file) {
        setPreview(await api<Preview>('/api/import/csv/preview', {
          method: 'POST', body: { accountId: Number(accountId), content: await readText(file) },
        }));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не вдалося прочитати виписку');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Імпорт виписок"
        description="Завантажте операції з банку замість ручного введення. Категорії підбираються автоматично за вашими правилами, MCC-кодом і назвою магазину."
      />

      {
        preview ? (
          <>
            <Button variant="ghost" size="sm" className="mb-3" onClick={ reset }>← Змінити параметри</Button>
            <PreviewTable preview={ preview } source={ source } accountId={ accountId } onDone={ reset } />
          </>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <Panel>
              <div role="tablist" aria-label="Джерело" className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-sunken p-1">
                {
                  ([['monobank', 'Monobank'], ['csv', 'Файл CSV']] as const).map(([v, l]) => (
                    <button
                      key={ v }
                      type="button"
                      role="tab"
                      aria-selected={ source === v }
                      onClick={ () => { setSource(v); setError(undefined); } }
                      className={ cn('h-9 rounded-md text-sm font-medium', source === v ? 'bg-surface shadow-sm' : 'text-muted hover:text-ink') }
                    >
                      { l }
                    </button>
                  ))
                }
              </div>

              {
                source === 'monobank' && !monoAccounts && (
                  <form onSubmit={ connectMonobank } className="flex flex-col gap-4">
                    <Field
                      label="Особистий токен Monobank"
                      hint={ <>Отримайте на <a href="https://api.monobank.ua/" target="_blank" rel="noreferrer" className="text-forest underline">api.monobank.ua</a> (вхід через застосунок). Токен не зберігається.</> }
                      error={ error }
                    >
                      <input type="password" autoComplete="off" className="control font-mono" value={ token } onChange={ (e) => setToken(e.target.value) } placeholder="uXyZ…" />
                    </Field>
                    <div><Button type="submit" icon={ <KeyRound size={ 16 } /> } loading={ loading } disabled={ token.trim().length < 10 }>Підключити</Button></div>
                  </form>
                )
              }

              {
                (source === 'csv' || monoAccounts) && (
                  <form onSubmit={ loadPreview } className="flex flex-col gap-4">
                    {
                      source === 'monobank' && monoAccounts && (
                        <>
                          <Field label="Картка Monobank">
                            <select className="control" value={ monoAccount } onChange={ (e) => { setMonoAccount(e.target.value); setAccountId(''); } }>
                              { monoAccounts.map((a) => <option key={ a.id } value={ a.id }>{ a.title }, { a.currency }</option>) }
                            </select>
                          </Field>
                          <div className="grid grid-cols-2 gap-3">
                            <Field label="З дати"><input type="date" className="control" value={ from } onChange={ (e) => setFrom(e.target.value) } /></Field>
                            <Field label="По дату" hint="Не більше 31 дня"><input type="date" className="control" value={ to } max={ todayISO() } onChange={ (e) => setTo(e.target.value) } /></Field>
                          </div>
                        </>
                      )
                    }
                    {
                      source === 'csv' && (
                        <label
                          className={
                            cn(
                              'flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center text-sm transition-colors',
                              file ? 'border-forest bg-mint-soft text-forest' : 'border-[#c3cac1] text-muted hover:border-forest',
                            )
                          }
                        >
                          <FileSpreadsheet size={ 26 } aria-hidden />
                          { file ? file.name : 'Оберіть CSV-файл виписки (Приват24, інші банки)' }
                          <input type="file" accept=".csv,.txt,text/csv" className="sr-only" onChange={ (e) => setFile(e.target.files?.[0] ?? null) } />
                        </label>
                      )
                    }
                    <Field label="У який рахунок застосунку" hint={ selectedMono ? `Показано рахунки у ${selectedMono.currency}` : undefined }>
                      <AccountSelect accounts={ targetAccounts } value={ accountId } onChange={ setAccountId } />
                    </Field>
                    { error && <p role="alert" className="rounded-lg bg-expense-soft px-3 py-2 text-sm text-expense">{ error }</p> }
                    <div className="flex gap-2">
                      <Button type="submit" icon={ <Upload size={ 16 } /> } loading={ loading } disabled={ !accountId || (source === 'csv' ? !file : !monoAccount) }>
                    Показати операції
                      </Button>
                      { source === 'monobank' && <Button variant="ghost" onClick={ () => { setMonoAccounts(null); setToken(''); } }>Інший токен</Button> }
                    </div>
                  </form>
                )
              }
            </Panel>

            <aside className="space-y-4 text-sm text-muted">
              <div className="rounded-[var(--radius-panel)] border border-line bg-surface p-5">
                <p className="font-medium text-ink">Як це працює</p>
                <ol className="mt-2 list-decimal space-y-1.5 pl-4">
                  <li>Оберіть джерело й рахунок, куди потраплять операції.</li>
                  <li>Перегляньте список: категорії вже підібрані, дублікати позначені.</li>
                  <li>Натисніть «Імпортувати». Повторний імпорт тієї ж виписки нічого не задублює.</li>
                </ol>
              </div>
              <div className="rounded-[var(--radius-panel)] border border-line bg-surface p-5">
                <p className="font-medium text-ink">Свої правила</p>
                <p className="mt-1">Додайте правило «uklon → Транспорт», і наступні імпорти категоризуються саме так.</p>
                <Link href="/categories#rules" className="mt-2 inline-block font-medium text-forest hover:underline">Налаштувати правила</Link>
              </div>
            </aside>
          </div>
        )
      }
    </>
  );
}
