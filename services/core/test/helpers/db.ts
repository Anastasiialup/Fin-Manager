import { PGlite } from '@electric-sql/pglite';
import { exporterFor } from '@fin/integrations/src/reports/exporters';
import { parseStatementCsv } from '@fin/integrations/src/statements/csv';
import { MonobankClient } from '@fin/integrations/src/statements/monobank';
import { fakeMonobankFetch } from '@fin/integrations/test/fakes';
import { RatesService, type RatesProvider, type RatesTable } from '@fin/shared/rates';
import { drizzle } from 'drizzle-orm/pglite';
import type { Db } from '../../database/drizzle';
import { migrate, type SqlExecutor } from '../../database/migrator';
import * as schema from '../../database/schema';
import { buildServices } from '../../src/domain/composition';
import type { ImageStorage, IntegrationPorts } from '../../src/domain/ports';

export { fakeMonobankFetch };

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
  uploads: { fileName: string; folder: string; contentType: string }[] = [];

  async upload({ fileName, folder, contentType }: { body: Buffer; fileName: string; folder: string; contentType: string }) {
    this.uploads.push({ fileName, folder, contentType });
    return `https://ik.example${folder}/${fileName}`;
  }
}

/**
 * Порти інтеграцій для тестів домену: ті самі модулі сервісу інтеграцій, викликані напряму
 * (без HTTP). Контракт HTTP між сервісами окремо перевіряє integrations-client.test.ts.
 */
export function inProcessIntegrations(deps: {
  rates: RatesProvider; storage: ImageStorage; monobankFetch?: typeof fakeMonobankFetch;
}): IntegrationPorts {
  const monobank = new MonobankClient(deps.monobankFetch ?? fakeMonobankFetch);
  return {
    rates: deps.rates,
    storage: deps.storage,
    statements: {
      monobankAccounts: (token) => monobank.accounts(token),
      monobankStatement: (i) => monobank.statement(i.token, i.accountId, i.from, i.to, i.currency),
      parseCsv: async (content, currency) => parseStatementCsv(content, currency),
    },
    reports: { render: (format, report) => exporterFor(format).export(report) },
  };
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
    integrations: inProcessIntegrations({ rates: provider, storage }),
    today: () => clock.today,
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
