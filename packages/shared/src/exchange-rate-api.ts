import { AppError } from './errors';
import type { RatesProvider, RatesTable } from './rates';

/*
 * Патерн «Адаптер» (Adapter): перетворює відповідь exchangerate-api.com на RatesTable.
 * Ключ API передається ззовні: його має лише сервіс інтеграцій (і разовий скрипт міграції даних v1).
 */

type FetchLike = (input: string) => Promise<Response>;

export class ExchangeRateApiProvider implements RatesProvider {
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  async fetchRates(base: string): Promise<RatesTable> {
    const url = `https://v6.exchangerate-api.com/v6/${encodeURIComponent(this.apiKey)}/latest/${encodeURIComponent(base)}`;
    let res: Response;
    try {
      res = await this.fetchImpl(url);
    } catch {
      throw new AppError(503, 'RATES_UNAVAILABLE', 'Сервіс курсів валют недоступний');
    }
    const body = await res.json().catch(() => null) as {
      result?: string;
      conversion_rates?: Record<string, number>;
      time_last_update_utc?: string;
      'error-type'?: string;
    } | null;

    if (!res.ok || !body || body.result !== 'success' || !body.conversion_rates) {
      const reason = body?.['error-type'] ?? `HTTP ${res.status}`;
      throw new AppError(503, 'RATES_UNAVAILABLE', `Не вдалося отримати курси валют (${reason})`);
    }

    return {
      base,
      rates: body.conversion_rates,
      updatedAt: body.time_last_update_utc
        ? new Date(body.time_last_update_utc).toISOString()
        : new Date().toISOString(),
    };
  }
}
