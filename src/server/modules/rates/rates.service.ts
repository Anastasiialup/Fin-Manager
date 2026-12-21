import { convertMinor, type Minor } from '../../../shared/money';
import { AppError } from '../../http/errors';

/*
 * Сервіс курсів валют.
 *
 * У v1 браузер напряму звертався до exchangerate-api.com, а ключ API лежав
 * у клієнтському коді (CurrencyConverter.tsx), тобто був доступний будь-кому.
 * Тепер запити йдуть лише з сервера, ключ береться з .env (EXCHANGE_RATE_API_KEY),
 * а відповіді кешуються, щоб не витрачати ліміт безкоштовного тарифу.
 */

export type RatesTable = {
  base: string;
  rates: Record<string, number>;
  updatedAt: string;
};

export type RatesProvider = {
  fetchRates(base: string): Promise<RatesTable>;
};

type FetchLike = (input: string, init?: RequestInit & { next?: { revalidate?: number } }) => Promise<Response>;

export class ExchangeRateApiProvider implements RatesProvider {
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  async fetchRates(base: string): Promise<RatesTable> {
    const url = `https://v6.exchangerate-api.com/v6/${encodeURIComponent(this.apiKey)}/latest/${encodeURIComponent(base)}`;
    let res: Response;
    try {
      res = await this.fetchImpl(url, { next: { revalidate: 60 * 60 * 6 } });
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

/*
 * Патерн «Замісник» (Proxy): кешуючий провайдер з тим самим інтерфейсом, що й справжній.
 * RatesService не знає, чи курси прийшли з мережі, чи з кешу, а безкоштовний ліміт
 * exchangerate-api (1500 запитів на місяць) не вичерпується за день.
 */
export class CachedRatesProvider implements RatesProvider {
  private readonly cache = new Map<string, { value: RatesTable; expiresAt: number }>();

  constructor(
    private readonly inner: RatesProvider,
    private readonly ttlMs = 1000 * 60 * 60 * 6,
    private readonly now: () => number = Date.now,
  ) {}

  async fetchRates(base: string): Promise<RatesTable> {
    const key = base.toUpperCase();
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > this.now()) return hit.value;
    const value = await this.inner.fetchRates(key);
    this.cache.set(key, { value, expiresAt: this.now() + this.ttlMs });
    return value;
  }
}

export class RatesService {
  constructor(private readonly provider: RatesProvider) {}

  getRates(base: string): Promise<RatesTable> {
    return this.provider.fetchRates(base.toUpperCase());
  }

  async getRate(from: string, to: string): Promise<number> {
    const src = from.toUpperCase();
    const dst = to.toUpperCase();
    if (src === dst) return 1;

    const table = await this.getRates(src);
    const rate = table.rates[dst];
    if (!rate) {
      throw new AppError(422, 'UNKNOWN_CURRENCY', `Невідома валюта: ${dst}`);
    }
    return rate;
  }

  async convert(amount: Minor, from: string, to: string): Promise<{ amount: Minor; rate: number }> {
    const rate = await this.getRate(from, to);
    return { amount: convertMinor(amount, rate), rate };
  }
}
