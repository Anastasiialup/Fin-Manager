import 'server-only';
import { getDb } from '../../database/drizzle';
import { AppError } from './http/errors';
import { MonobankClient } from './modules/import/sources/monobank';
import { CachedRatesProvider, ExchangeRateApiProvider, RatesService, type RatesProvider } from './modules/rates/rates.service';
import { ImageKitStorage } from './modules/uploads/uploads.service';
import { buildServices, type Services } from './services';

/*
 * Композиційний корінь застосунку: реальна БД, провайдер курсів з ключем із .env
 * і ImageKit. Маршрути API та серверні компоненти беруть готові сервіси звідси.
 */

/** Ключ API курсів читається з .env лише в момент запиту до провайдера. */
class EnvRatesProvider implements RatesProvider {
  fetchRates(base: string) {
    const key = process.env.EXCHANGE_RATE_API_KEY;
    if (!key) {
      throw new AppError(503, 'RATES_NOT_CONFIGURED', 'Конвертація недоступна: EXCHANGE_RATE_API_KEY не задано у .env');
    }
    return new ExchangeRateApiProvider(key).fetchRates(base);
  }
}

let services: Services | null = null;

export function getServices(): Services {
  if (!services) {
    services = buildServices(getDb(), {
      rates: new RatesService(new CachedRatesProvider(new EnvRatesProvider())),
      monobank: new MonobankClient(),
      storage: new ImageKitStorage(() => ({
        publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
        privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
        urlEndpoint: process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT,
      })),
    });
  }
  return services;
}
