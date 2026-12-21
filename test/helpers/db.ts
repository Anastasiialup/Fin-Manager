import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import type { Db } from '../../database/drizzle';
import { migrate, type SqlExecutor } from '../../database/migrator';
import * as schema from '../../database/schema';
import { MonobankClient } from '../../src/server/modules/import/sources/monobank';
import { RatesService, type RatesProvider, type RatesTable } from '../../src/server/modules/rates/rates.service';
import type { ImageStorage } from '../../src/server/modules/uploads/uploads.service';
import { buildServices } from '../../src/server/services';

/** Фейковий Monobank API: дві картки і виписка з трьох операцій. */
export const fakeMonobankFetch = async (url: string, init?: RequestInit): Promise<Response> => {
  const token = (init?.headers as Record<string, string>)['X-Token'];
  if (token === 'bad-token-123') return new Response('{}', { status: 403 });
  if (url.endsWith('/personal/client-info')) {
    return Response.json({
      accounts: [
        { id: 'acc-uah', currencyCode: 980, balance: 1234500, type: 'black', maskedPan: ['537541******1234'] },
        { id: 'acc-usd', currencyCode: 840, balance: 10000, type: 'white', maskedPan: ['444111******9876'] },
      ],
      jars: [{ id: 'jar-1', title: 'На відпустку', currencyCode: 980, balance: 500000 }],
    });
  }
  if (url.includes('/personal/statement/acc-uah/')) {
    return Response.json([
      { id: 'm1', time: 1797336000, description: 'Сільпо', mcc: 5411, amount: -45050 },
      { id: 'm2', time: 1797346000, description: 'Uklon', mcc: 4121, amount: -18900 },
      { id: 'm3', time: 1797356000, description: 'Від: Олена П.', mcc: 4829, amount: 100000, comment: 'борг' },
    ]);
  }
  return new Response('[]', { status: 200 });
};

/** Фіксовані курси для тестів: 1 USD = 41.5 UAH, 1 EUR = 45 UAH. */
export const TEST_RATES: Record<string, Record<string, number>> = {
  UAH: { UAH: 1, USD: 1 / 41.5, EUR: 1 / 45 },
  USD: { USD: 1, UAH: 41.5, EUR: 0.92 },
  EUR: { EUR: 1, UAH: 45, USD: 1.087 },
};

export class FakeRatesProvider implements RatesProvider {
  calls = 0;

  async fetchRates(base: string): Promise<RatesTable> {
    this.calls += 1;
    const rates = TEST_RATES[base];
    if (!rates) throw new Error(`no rates for ${base}`);
    return { base, rates, updatedAt: '2026-12-01T00:00:00.000Z' };
  }
}

export class FakeStorage implements ImageStorage {
  uploads: { fileName: string; folder: string }[] = [];

  async upload(_: Buffer, fileName: string, folder: string) {
    this.uploads.push({ fileName, folder });
    return `https://ik.example/${folder}/${fileName}`;
  }
}

export function pgliteExecutor(pg: PGlite): SqlExecutor {
  return {
    query: async (text, params) => (await pg.query(text, params as unknown[])).rows as never,
    transaction: async (statements) => {
      await pg.transaction(async (tx) => {
        for (const s of statements) {
          // eslint-disable-next-line no-await-in-loop
          await tx.query(s.text, s.params as unknown[]);
        }
      });
    },
  };
}

export async function createTestApp() {
  const pg = new PGlite();
  const provider = new FakeRatesProvider();
  const rates = new RatesService(provider);
  await migrate(pgliteExecutor(pg), { rates, log: () => {} });
  const db = drizzle(pg, { schema }) as unknown as Db;
  const storage = new FakeStorage();
  const clock = { today: '2026-12-15' };
  const services = buildServices(db, {
    rates, storage, monobank: new MonobankClient(fakeMonobankFetch), today: () => clock.today,
  });

  async function createUser(name = 'anna', baseCurrency = 'UAH') {
    const id = await services.users.register({ username: name, email: `${name}@test.ua`, password: 'secret123' });
    if (baseCurrency !== 'UAH') await pg.query('UPDATE "User" SET "baseCurrency" = $1 WHERE id = $2', [baseCurrency, id]);
    return id;
  }

  /** Рахунок користувача у валюті (картка за замовчуванням для UAH, новий — для інших валют). */
  async function accountOf(userId: number, currency = 'UAH') {
    const list = await services.accounts.list(userId);
    const found = list.find((a) => a.currency === currency && a.type === 'card');
    if (found) return found.id;
    return (await services.accounts.create(userId, { name: `Картка ${currency}`, type: 'card', currency })).id;
  }

  return {
    pg, db, services, provider, storage, clock, createUser, accountOf, close: () => pg.close(),
  };
}

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;
