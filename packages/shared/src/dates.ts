/*
 * Календарні утиліти. Працюють із датами без часу у форматі РРРР-ММ-ДД (UTC),
 * щоб місяць не «з'їжджав» через часовий пояс сервера чи браузера.
 */

export type ISODate = string; // 'YYYY-MM-DD'
export type MonthKey = string; // 'YYYY-MM'

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): ISODate {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function parseISODate(s: ISODate): Date {
  return new Date(`${s}T00:00:00Z`);
}

/** Сьогоднішня дата в часовому поясі користувача (за замовчуванням — Київ). */
export function todayISO(timeZone = 'Europe/Kyiv', now = new Date()): ISODate {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(now);
}

export function monthKey(d: ISODate): MonthKey {
  return d.slice(0, 7);
}

export function monthStart(d: ISODate): ISODate {
  return `${d.slice(0, 7)}-01`;
}

export function addMonths(d: ISODate, n: number): ISODate {
  const date = parseISODate(monthStart(d));
  date.setUTCMonth(date.getUTCMonth() + n);
  return toISODate(date);
}

export function daysInMonth(d: ISODate): number {
  const date = parseISODate(monthStart(d));
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
}

export function dayOfMonth(d: ISODate): number {
  return Number(d.slice(8, 10));
}

/** Перелік ключів місяців [from, from+count). */
export function monthRange(from: ISODate, count: number): MonthKey[] {
  return Array.from({ length: count }, (_, i) => monthKey(addMonths(from, i)));
}

const MONTHS_SHORT = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const MONTHS_FULL = [
  'січень', 'лютий', 'березень', 'квітень', 'травень', 'червень',
  'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень',
];

export function monthLabel(key: MonthKey, variant: 'short' | 'full' = 'short'): string {
  const [y, m] = key.split('-').map(Number);
  const name = (variant === 'short' ? MONTHS_SHORT : MONTHS_FULL)[m - 1];
  return variant === 'short' ? name : `${name[0].toUpperCase()}${name.slice(1)} ${y}`;
}

export function formatDate(d: ISODate): string {
  const [y, m, day] = d.split('-');
  return `${day}.${m}.${y}`;
}
