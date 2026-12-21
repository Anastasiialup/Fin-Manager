/* eslint-disable no-console */
import { resolve } from 'node:path';
import { loadEnv } from '@fin/service-kit/env';
import { ExchangeRateApiProvider } from '@fin/shared/exchange-rate-api';
import { RatesService } from '@fin/shared/rates';
import { migrate } from '../database/migrator';
import { createExecutor } from './db-executor';

/*
 * Запуск: npm run db:migrate
 * Читає DATABASE_URL і EXCHANGE_RATE_API_KEY з .env.local або .env.
 * Перед запуском на робочій базі Neon створіть гілку (Branch) у панелі Neon:
 * це миттєва копія БД, до якої можна повернутися.
 */

loadEnv(resolve(__dirname, '..'));

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL не задано у .env');

  const exec = createExecutor(url);
  const apiKey = process.env.EXCHANGE_RATE_API_KEY;
  const rates = apiKey ? new RatesService(new ExchangeRateApiProvider(apiKey)) : undefined;

  await migrate(exec, { rates, log: console.log });
}

main().catch((err) => {
  console.error('Міграція не вдалася:', err instanceof Error ? err.message : err);
  process.exit(1);
});
