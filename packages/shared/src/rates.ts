import { AppError } from './errors';
import { convertMinor, type Minor } from './money';

/*
 * Курси валют: спільний контракт і логіка конвертації.
 *
 * У v1 браузер напряму звертався до exchangerate-api.com, а ключ API лежав у клієнтському коді.
 * Тепер справжній провайдер (з ключем) живе лише в сервісі інтеграцій. Основний сервіс отримує
 * курси через HTTP-адаптер з тим самим інтерфейсом RatesProvider і кешує їх через той самий Proxy.
 */

export type RatesTable = {
  base: string;
  rates: Record<string, number>;
  updatedAt: string;
};

export type RatesProvider = {
  fetchRates(base: string): Promise<RatesTable>;
};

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
