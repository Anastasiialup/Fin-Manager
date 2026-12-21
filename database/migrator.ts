import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/*
 * Раннер міграцій схеми v1 -> v2.
 *
 * Не залежить від драйвера: працює з Neon (scripts/migrate.ts) і з PGlite (інтеграційні тести).
 * Кожна міграція виконується в одній транзакції разом із записом у таблицю _migrations,
 * тож база ніколи не залишається «наполовину оновленою».
 */

export type Statement = { text: string; params?: unknown[] };

export interface SqlExecutor {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  transaction(statements: Statement[]): Promise<void>;
}

export interface RateLookup {
  getRate(from: string, to: string): Promise<number>;
}

export type MigrationContext = {
  rates?: RateLookup;
  log: (message: string) => void;
};

export type Migration = {
  id: string;
  description: string;
  plan: (exec: SqlExecutor, ctx: MigrationContext) => Promise<Statement[]>;
};

const MIGRATIONS_DIR = join(__dirname, 'migrations');

export function splitStatements(source: string): Statement[] {
  return source
    .split('--> statement-breakpoint')
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.replace(/--.*$/gm, '').trim().length > 0)
    .map((text) => ({ text }));
}

const fromSqlFile = (file: string) => async (): Promise<Statement[]> => splitStatements(
  readFileSync(join(MIGRATIONS_DIR, file), 'utf8'),
);

/** Крок 0002: перерахунок сум у валюті, відмінній від базової, за актуальним курсом. */
async function planBaseAmountBackfill(exec: SqlExecutor, ctx: MigrationContext): Promise<Statement[]> {
  const pending = await exec.query<{ currency: string; baseCurrency: string; count: string | number }>(
    `SELECT r."currency", u."baseCurrency", count(*) AS "count"
       FROM "FinancialRecord" r JOIN "User" u ON u."id" = r."userId"
      WHERE r."amountBase" IS NULL
      GROUP BY r."currency", u."baseCurrency"`,
  );

  if (pending.length === 0) {
    ctx.log('  усі записи вже мають суму в базовій валюті');
    return [];
  }
  if (!ctx.rates) {
    throw new Error(
      'Є записи в іноземній валюті, але EXCHANGE_RATE_API_KEY не задано — не можу перерахувати суми.',
    );
  }

  const statements: Statement[] = [];
  for (const row of pending) {
    // eslint-disable-next-line no-await-in-loop
    const rate = await ctx.rates.getRate(row.currency, row.baseCurrency);
    ctx.log(`  ${row.currency} -> ${row.baseCurrency}: курс ${rate}, записів ${row.count}`);
    statements.push({
      text: `UPDATE "FinancialRecord" r
                SET "amountBase" = round(r."amount" * $1::numeric, 2), "rate" = $1::numeric
               FROM "User" u
              WHERE u."id" = r."userId" AND r."amountBase" IS NULL
                AND r."currency" = $2 AND u."baseCurrency" = $3`,
      params: [String(rate), row.currency, row.baseCurrency],
    });
  }
  return statements;
}

export const migrations: Migration[] = [
  { id: '0000_baseline', description: 'базова схема v1 (лише для порожньої БД)', plan: fromSqlFile('0000_baseline.sql') },
  { id: '0001_reengineering', description: 'структура v2 і перенесення даних', plan: fromSqlFile('0001_reengineering.sql') },
  { id: '0002_backfill_base_amounts', description: 'суми в базовій валюті', plan: planBaseAmountBackfill },
  { id: '0003_finalize', description: 'NOT NULL і видалення month/year', plan: fromSqlFile('0003_finalize.sql') },
  { id: '0004_accounts', description: 'рахунки, скарбнички, перекази, регулярні платежі, імпорт', plan: fromSqlFile('0004_accounts.sql') },
];

export async function migrate(exec: SqlExecutor, ctx: MigrationContext): Promise<string[]> {
  await exec.query(`CREATE TABLE IF NOT EXISTS "_migrations" (
    "id" text PRIMARY KEY,
    "appliedAt" timestamptz NOT NULL DEFAULT now()
  )`);
  const applied = new Set(
    (await exec.query<{ id: string }>('SELECT "id" FROM "_migrations"')).map((r) => r.id),
  );

  const done: string[] = [];
  for (const migration of migrations.filter((m) => !applied.has(m.id))) {
    ctx.log(`→ ${migration.id}: ${migration.description}`);
    // eslint-disable-next-line no-await-in-loop
    const statements = await migration.plan(exec, ctx);
    statements.push({ text: 'INSERT INTO "_migrations" ("id") VALUES ($1)', params: [migration.id] });
    // eslint-disable-next-line no-await-in-loop
    await exec.transaction(statements);
    done.push(migration.id);
  }
  ctx.log(done.length ? `Застосовано міграцій: ${done.length}` : 'База вже актуальна');
  return done;
}
