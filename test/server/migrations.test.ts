import { PGlite } from '@electric-sql/pglite';
import { migrate, migrations, splitStatements } from '../../database/migrator';
import { pgliteExecutor } from '../helpers/db';

const legacySeed = `
  INSERT INTO "User"(username, email, password) VALUES ('anna', 'a@a.ua', 'hash'), ('oauth', 'g@g.ua', '');
  INSERT INTO "Category"(name, type, color, "userId") VALUES
    ('Їжа', 'expense', '#f00', 1), ('Заощадження', 'expense', '#0f0', 1), ('Чужа', 'expense', '#00f', 2);
  INSERT INTO "FinancialRecord"("userId", amount, currency, type, "categoryId", month, year) VALUES
    (1, 100.50, 'UAH', 'expense', 1, 'Березень', 2025),
    (1, 20, 'usd', 'income', NULL, 'травня', 2025),
    (1, 5, '₴', 'expense', 2, '12', 2024),
    (1, 7, 'гривні', 'expense', 3, 'щось', 2025);
  INSERT INTO "Goal"(name, price, currency, status, "userId") VALUES
    ('Ноутбук', 30000, '₴', 'achieved', 1), ('Авто', 5000, '$', 'not_completed', 1);
`;

async function legacyDb() {
  const pg = new PGlite();
  const exec = pgliteExecutor(pg);
  // лише базова схема v1 — так виглядає робоча БД до реінжинірингу
  await exec.transaction(await migrations[0].plan(exec, { log: () => {} }));
  await pg.exec(legacySeed);
  await pg.exec(`CREATE TABLE "_migrations" ("id" text PRIMARY KEY, "appliedAt" timestamptz NOT NULL DEFAULT now());
    INSERT INTO "_migrations" ("id") VALUES ('0000_baseline');`);
  return { pg, exec };
}

const rates = { getRate: async (from: string) => ({ USD: 41.5, EUR: 45 } as Record<string, number>)[from] ?? 1 };

describe('міграція v1 -> v2', () => {
  it('розбиває SQL-файл на інструкції за маркером drizzle', () => {
    expect(splitStatements('SELECT 1;\n--> statement-breakpoint\n-- коментар\n--> statement-breakpoint\nSELECT 2;'))
      .toEqual([{ text: 'SELECT 1;' }, { text: 'SELECT 2;' }]);
  });

  it('переносить дані: дати, валюти, суми в базовій валюті, прапорець заощаджень', async () => {
    const { pg, exec } = await legacyDb();
    const applied = await migrate(exec, { rates, log: () => {} });
    expect(applied).toEqual(['0001_reengineering', '0002_backfill_base_amounts', '0003_finalize', '0004_accounts']);

    const { rows } = await pg.query<Record<string, unknown>>(
      'SELECT id, currency, "amountBase", "occurredOn"::text AS d, "categoryId", description FROM "FinancialRecord" ORDER BY id',
    );
    expect(rows).toEqual([
      { id: 1, currency: 'UAH', amountBase: '100.50', d: '2025-03-01', categoryId: 1, description: null },
      { id: 2, currency: 'USD', amountBase: '830.00', d: '2025-05-01', categoryId: null, description: null },
      { id: 3, currency: 'UAH', amountBase: '5.00', d: '2024-12-01', categoryId: 2, description: null },
      // нерозпізнана валюта збережена в описі, чужа категорія відв'язана
      { id: 4, currency: 'UAH', amountBase: '7.00', d: '2025-01-01', categoryId: null, description: '[міграція: валюта "гривні"]' },
    ]);

    const savings = await pg.query('SELECT name FROM "Category" WHERE "isSavings"');
    expect(savings.rows).toEqual([{ name: 'Заощадження' }]);
    const oauth = await pg.query('SELECT password FROM "User" WHERE id = 2');
    expect(oauth.rows).toEqual([{ password: null }]);
    const goals = await pg.query('SELECT currency, "achievedAt" IS NOT NULL AS done FROM "Goal" ORDER BY id');
    expect(goals.rows).toEqual([{ currency: 'UAH', done: true }, { currency: 'USD', done: false }]);

    // 0004: кожна валюта отримала свій рахунок, а кожен запис — рахунок у своїй валюті
    const accs = await pg.query<{ userId: number; currency: string; name: string }>(
      'SELECT "userId", currency, name FROM "Account" ORDER BY "userId", currency',
    );
    expect(accs.rows).toEqual([
      { userId: 1, currency: 'UAH', name: 'Основний рахунок' },
      { userId: 1, currency: 'USD', name: 'Основний рахунок USD' },
      { userId: 2, currency: 'UAH', name: 'Основний рахунок' },
    ]);
    const mismatched = await pg.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM "FinancialRecord" r JOIN "Account" a ON a.id = r."accountId" WHERE a.currency <> r.currency',
    );
    expect(mismatched.rows[0].n).toBe(0);

    const cols = await pg.query('SELECT column_name FROM information_schema.columns WHERE table_name = \'FinancialRecord\' AND column_name IN (\'month\', \'year\')');
    expect(cols.rows).toHaveLength(0);
    await pg.close();
  });

  it('ідемпотентна: повторний запуск нічого не змінює', async () => {
    const { pg, exec } = await legacyDb();
    await migrate(exec, { rates, log: () => {} });
    expect(await migrate(exec, { rates, log: () => {} })).toEqual([]);
    await pg.close();
  });

  it('після міграції видалення користувача каскадно прибирає його дані', async () => {
    const { pg, exec } = await legacyDb();
    await migrate(exec, { rates, log: () => {} });
    await pg.query('DELETE FROM "User" WHERE id = 1');
    const left = await pg.query<{ n: number }>('SELECT count(*)::int AS n FROM "FinancialRecord"');
    expect(left.rows[0].n).toBe(0);
    await pg.close();
  });

  it('не перераховує іноземні суми без провайдера курсів і відкочує крок цілком', async () => {
    const { pg, exec } = await legacyDb();
    await expect(migrate(exec, { log: () => {} })).rejects.toThrow(/EXCHANGE_RATE_API_KEY/);
    const done = await pg.query<{ id: string }>('SELECT id FROM "_migrations" ORDER BY id');
    expect(done.rows.map((r) => r.id)).toEqual(['0000_baseline', '0001_reengineering']);
    await pg.close();
  });

  it('на порожній БД створює схему з нуля', async () => {
    const pg = new PGlite();
    await migrate(pgliteExecutor(pg), { rates, log: () => {} });
    const tables = await pg.query<{ t: string }>('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = \'public\' ORDER BY 1');
    expect(tables.rows.map((r) => r.t)).toEqual([
      'Account', 'Budget', 'Category', 'CategoryRule', 'FinancialRecord', 'Goal', 'GoalContribution',
      'RecurringRule', 'Transfer', 'User', '_migrations',
    ]);
    await pg.close();
  });
});
