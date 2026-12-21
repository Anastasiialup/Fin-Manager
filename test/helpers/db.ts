import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import type { Db } from '../../database/drizzle';
import { migrate, type SqlExecutor } from '../../database/migrator';
import * as schema from '../../database/schema';
import { RatesService, type RatesProvider, type RatesTable } from '../../src/server/modules/rates/rates.service';
import type { ImageStorage } from '../../src/server/modules/uploads/uploads.service';
import { buildServices } from '../../src/server/services';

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
  const services = buildServices(db, { rates, storage });

  async function createUser(name = 'anna', baseCurrency = 'UAH') {
    const id = await services.users.register({ username: name, email: `${name}@test.ua`, password: 'secret123' });
    if (baseCurrency !== 'UAH') await pg.query('UPDATE "User" SET "baseCurrency" = $1 WHERE id = $2', [baseCurrency, id]);
    return id;
  }

  return { pg, db, services, provider, storage, createUser, close: () => pg.close() };
}

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;
