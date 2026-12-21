import { AppError } from '@fin/shared/errors';
import { ExchangeRateApiProvider } from '@fin/shared/exchange-rate-api';
import { CachedRatesProvider, RatesService, type RatesProvider } from '@fin/shared/rates';

/** Ключ API курсів читається зі змінних середовища лише в момент запиту і нікуди не передається. */
export class EnvRatesProvider implements RatesProvider {
  constructor(private readonly env: Record<string, string | undefined> = process.env) {}

  fetchRates(base: string) {
    const key = this.env.EXCHANGE_RATE_API_KEY;
    if (!key) {
      throw new AppError(503, 'RATES_NOT_CONFIGURED', 'Конвертація недоступна: EXCHANGE_RATE_API_KEY не задано у .env');
    }
    return new ExchangeRateApiProvider(key).fetchRates(base);
  }
}

/** Справжній провайдер, обгорнутий кешем на 6 годин (Proxy). */
export function createRatesService(provider: RatesProvider = new EnvRatesProvider()) {
  return new RatesService(new CachedRatesProvider(provider));
}
