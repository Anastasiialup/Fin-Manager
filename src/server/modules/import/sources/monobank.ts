import { AppError, badRequest } from '../../../http/errors';
import type { StatementRow } from '../types';

/*
 * Патерн «Адаптер» (Adapter): перетворює відповіді Monobank Open API
 * (https://api.monobank.ua/docs/) на внутрішній формат StatementRow.
 * Решта застосунку не знає про ISO-коди валют, Unix-час чи заголовок X-Token.
 * Токен не зберігається: його вводять для кожного імпорту.
 */

const ISO_NUMERIC: Record<number, string> = {
  980: 'UAH', 840: 'USD', 978: 'EUR', 985: 'PLN', 826: 'GBP', 756: 'CHF', 203: 'CZK', 124: 'CAD', 392: 'JPY',
};

export type MonobankAccount = {
  id: string;
  currency: string;
  balance: string;
  title: string;
};

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export const MONOBANK_MAX_PERIOD_DAYS = 31;

/** Unix-час початку чи кінця дня за київським часом (з урахуванням літнього часу). */
export function kyivDayBoundary(date: string, end: boolean): number {
  const time = end ? '23:59:59' : '00:00:00';
  const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', hour: '2-digit', hourCycle: 'h23' });
  for (const offset of ['+02:00', '+03:00']) {
    const ts = Date.parse(`${date}T${time}${offset}`);
    if (hourFmt.format(ts) === time.slice(0, 2)) return Math.floor(ts / 1000);
  }
  return Math.floor(Date.parse(`${date}T${time}+02:00`) / 1000);
}

export class MonobankClient {
  constructor(private readonly fetchImpl: FetchLike = fetch, private readonly baseUrl = 'https://api.monobank.ua') {}

  private async request<T>(path: string, token: string): Promise<T> {
    if (!token.trim()) throw badRequest('Вкажіть токен Monobank');
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, { headers: { 'X-Token': token.trim() }, cache: 'no-store' });
    } catch {
      throw new AppError(503, 'MONOBANK_UNAVAILABLE', 'Monobank не відповідає. Спробуйте пізніше.');
    }
    if (res.status === 429) {
      throw new AppError(429, 'MONOBANK_RATE_LIMIT', 'Monobank дозволяє один запит на хвилину. Зачекайте 60 секунд.');
    }
    if (res.status === 401 || res.status === 403) {
      throw new AppError(400, 'MONOBANK_TOKEN', 'Токен Monobank недійсний. Отримайте новий на api.monobank.ua');
    }
    if (!res.ok) throw new AppError(502, 'MONOBANK_ERROR', `Monobank повернув помилку (HTTP ${res.status})`);
    return res.json() as Promise<T>;
  }

  async accounts(token: string): Promise<MonobankAccount[]> {
    const info = await this.request<{
      accounts: { id: string; currencyCode: number; balance: number; type: string; maskedPan?: string[] }[];
      jars?: { id: string; title: string; currencyCode: number; balance: number }[];
    }>('/personal/client-info', token);
    const cards = info.accounts.map((a) => ({
      id: a.id,
      currency: ISO_NUMERIC[a.currencyCode] ?? String(a.currencyCode),
      balance: (a.balance / 100).toFixed(2),
      title: `${a.type === 'fop' ? 'ФОП' : 'Картка'} ${a.maskedPan?.[0]?.slice(-4) ? `•••• ${a.maskedPan[0].slice(-4)}` : a.type}`,
    }));
    const jars = (info.jars ?? []).map((j) => ({
      id: j.id,
      currency: ISO_NUMERIC[j.currencyCode] ?? String(j.currencyCode),
      balance: (j.balance / 100).toFixed(2),
      title: `Банка «${j.title}»`,
    }));
    return [...cards, ...jars];
  }

  async statement(token: string, accountId: string, from: string, to: string, currency: string): Promise<StatementRow[]> {
    const fromTs = kyivDayBoundary(from, false);
    const toTs = kyivDayBoundary(to, true);
    if (toTs < fromTs) throw badRequest('Кінець періоду раніший за початок');
    if (toTs - fromTs > (MONOBANK_MAX_PERIOD_DAYS * 24 + 1) * 3600) {
      throw badRequest(`Monobank віддає виписку не більше ніж за ${MONOBANK_MAX_PERIOD_DAYS} день`);
    }
    const items = await this.request<{
      id: string; time: number; description: string; mcc: number; amount: number; comment?: string;
    }[]>(`/personal/statement/${encodeURIComponent(accountId)}/${fromTs}/${toTs}`, token);

    return items.map((i) => ({
      externalId: `mono:${i.id}`,
      occurredOn: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date(i.time * 1000)),
      amount: i.amount,
      currency,
      description: [i.description, i.comment].filter(Boolean).join(' — '),
      mcc: i.mcc,
    }));
  }
}
