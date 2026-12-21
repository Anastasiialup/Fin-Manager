/* eslint-disable no-console */
import { config } from 'dotenv';
import { migrate } from '../database/migrator';
import { ExchangeRateApiProvider, RatesService } from '../src/server/modules/rates/rates.service';
import { createExecutor } from './db-executor';

/*
 * Запуск: npm run db:migrate
 * Читає DATABASE_URL і EXCHANGE_RATE_API_KEY з .env.local або .env.
 * Перед запуском на робочій базі Neon створіть гілку (Branch) у панелі Neon:
 * це миттєва копія БД, до якої можна повернутися.
 */

config({ path: '.env.local' });
config({ path: '.env' });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL не задано у .env');

  const { exec, close } = await createExecutor(url);
  const apiKey = process.env.EXCHANGE_RATE_API_KEY;
  const rates = apiKey ? new RatesService(new ExchangeRateApiProvider(apiKey)) : undefined;

  try {
    await migrate(exec, { rates, log: console.log });
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error('Міграція не вдалася:', err instanceof Error ? err.message : err);
  process.exit(1);
});
