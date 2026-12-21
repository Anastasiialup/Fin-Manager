'use client';

import { SUPPORTED_CURRENCIES, formatMoney, toMinor } from '@fin/shared/money';
import { ArrowLeftRight } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from 'components/ui/Button';
import { Dialog } from 'components/ui/Dialog';
import { Field } from 'components/ui/Field';
import { api } from 'lib/api-client';

type Result = { from: string; to: string; amount: string; result: string; rate: number; updatedAt: string };

/**
 * Конвертер валют. У v1 компонент сам ходив на exchangerate-api.com з ключем,
 * записаним просто в коді. Тепер браузер звертається лише до /api/rates/convert,
 * а ключ зберігається на сервері у .env.
 */
export function CurrencyConverterDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [amount, setAmount] = useState('100');
  const [from, setFrom] = useState('USD');
  const [to, setTo] = useState('UAH');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function convert(e?: FormEvent) {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams({ amount: amount.replace(',', '.'), from, to });
      setResult(await api<Result>(`/api/rates/convert?${q}`));
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Не вдалося конвертувати');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={ open } onClose={ onClose } title="Конвертер валют" description="Курс оновлюється кілька разів на добу">
      <form onSubmit={ convert } className="flex flex-col gap-4 pb-5">
        <Field label="Сума">
          <input className="control num" inputMode="decimal" value={ amount } onChange={ (e) => setAmount(e.target.value) } />
        </Field>
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
          <Field label="З валюти">
            <select className="control" value={ from } onChange={ (e) => setFrom(e.target.value) }>
              { SUPPORTED_CURRENCIES.map((c) => <option key={ c }>{ c }</option>) }
            </select>
          </Field>
          <button
            type="button"
            onClick={ () => { setFrom(to); setTo(from); } }
            aria-label="Поміняти валюти місцями"
            className="mb-1 rounded-md p-2 text-muted hover:bg-ink/5 hover:text-ink"
          >
            <ArrowLeftRight size={ 18 } />
          </button>
          <Field label="У валюту">
            <select className="control" value={ to } onChange={ (e) => setTo(e.target.value) }>
              { SUPPORTED_CURRENCIES.map((c) => <option key={ c }>{ c }</option>) }
            </select>
          </Field>
        </div>
        <Button type="submit" loading={ loading }>Конвертувати</Button>
        <div aria-live="polite">
          {
            result && (
              <div className="rounded-lg bg-mint-soft px-4 py-3">
                <p className="num font-display text-xl font-medium">{ formatMoney(toMinor(result.result), result.to) }</p>
                <p className="num mt-0.5 text-[13px] text-muted">
                1 { result.from } = { result.rate.toLocaleString('uk-UA', { maximumFractionDigits: 4 }) } { result.to }
                </p>
              </div>
            )
          }
          { error && <p className="rounded-lg bg-expense-soft px-4 py-3 text-sm text-expense">{ error }</p> }
        </div>
      </form>
    </Dialog>
  );
}
