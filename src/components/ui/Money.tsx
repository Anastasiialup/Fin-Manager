import { formatMoney, toMinor } from '@fin/shared/money';
import { cn } from 'lib/cn';

type MoneyProps = {
  value: number | string; // мінорні одиниці (number) або NUMERIC-рядок
  currency: string;
  type?: 'income' | 'expense';
  compact?: boolean;
  className?: string;
};

/** Сума зі знаком і кольором: доходи зелені з «+», витрати — з «−». */
export function Money({
  value, currency, type, compact, className,
}: MoneyProps) {
  const minor = typeof value === 'string' ? toMinor(value) : value;
  const text = formatMoney(Math.abs(minor), currency, { compact });
  const sign = type === 'income' ? '+' : type === 'expense' ? '−' : minor < 0 ? '−' : '';
  return (
    <span className={ cn('num whitespace-nowrap', type === 'income' && 'text-income', className) }>
      { sign && <span aria-hidden>{ sign }</span> }
      { sign && <span className="sr-only">{ type === 'expense' || minor < 0 ? 'мінус ' : 'плюс ' }</span> }
      { text }
    </span>
  );
}

export function CategoryTag({ name, color }: { name: string | null; color: string | null }) {
  if (!name) return <span className="text-faint">Без категорії</span>;
  return (
    <span className="inline-flex max-w-full items-center gap-2">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={ { background: color ?? '#9ca3af' } } aria-hidden />
      <span className="truncate">{ name }</span>
    </span>
  );
}

export function Progress({ value, tone = 'forest', label }: { value: number; tone?: 'forest' | 'ochre' | 'expense'; label: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const bar = { forest: 'bg-forest', ochre: 'bg-ochre', expense: 'bg-expense' }[tone];
  return (
    <div
      role="progressbar"
      aria-label={ label }
      aria-valuemin={ 0 }
      aria-valuemax={ 100 }
      aria-valuenow={ Math.round(pct) }
      className="h-2 w-full overflow-hidden rounded-full bg-line-soft"
    >
      <div className={ cn('h-full rounded-full transition-[width] duration-500', bar) } style={ { width: `${pct}%` } } />
    </div>
  );
}
