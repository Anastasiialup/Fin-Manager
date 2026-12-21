/*
 * Робота з грошима в мінорних одиницях (копійках, центах).
 *
 * У v1 суми складались через parseFloat/Number, тому 0.1 + 0.2 давало 0.30000000000000004,
 * а підсумки за рік накопичували похибку. Тепер уся арифметика — цілі числа,
 * а в БД значення зберігаються як NUMERIC(14,2).
 */

export type Minor = number;

const DECIMAL_RE = /^(-)?(\d+)(?:[.,](\d{1,2}))?$/;

/** «1234.5» | 1234.5 -> 123450. Кидає помилку для некоректного значення. */
export function toMinor(value: string | number): Minor {
  const raw = typeof value === 'number' ? value.toFixed(2) : value.trim();
  const match = DECIMAL_RE.exec(raw);
  if (!match) {
    throw new Error(`Некоректна сума: "${value}"`);
  }
  const [, sign, whole, fraction = ''] = match;
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return sign ? -minor : minor;
}

/** 123450 -> «1234.50» (формат для NUMERIC у БД). */
export function fromMinor(minor: Minor): string {
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(Math.round(minor));
  const whole = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${fraction}`;
}

/** Переведення суми за курсом з банківським округленням до копійки. */
export function convertMinor(minor: Minor, rate: number): Minor {
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error(`Некоректний курс: ${rate}`);
  }
  return Math.round(minor * rate);
}

export function sumMinor(values: Minor[]): Minor {
  return values.reduce((acc, v) => acc + v, 0);
}

const formatters = new Map<string, Intl.NumberFormat>();

/** Форматування для інтерфейсу: 123450, 'UAH' -> «1 234,50 ₴». */
export function formatMoney(minor: Minor, currency: string, opts: { compact?: boolean } = {}): string {
  const key = `${currency}:${opts.compact ? 'c' : 'f'}`;
  let fmt = formatters.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat('uk-UA', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      maximumFractionDigits: opts.compact ? 0 : 2,
      minimumFractionDigits: opts.compact ? 0 : 2,
    });
    formatters.set(key, fmt);
  }
  return fmt.format(minor / 100);
}

export const SUPPORTED_CURRENCIES = ['UAH', 'USD', 'EUR', 'PLN', 'GBP', 'CHF', 'CZK', 'CAD', 'JPY'] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

/** Норма заощаджень, % (одна цифра після коми); null, якщо доходів не було. */
export function savingsRate(income: Minor, expense: Minor): number | null {
  if (income <= 0) return null;
  return Math.round(((income - expense) / income) * 1000) / 10;
}
