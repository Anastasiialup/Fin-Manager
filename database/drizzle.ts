import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema';

/** Тип БД, спільний для Neon (застосунок) і PGlite (автотести): сервіси не залежать від драйвера. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Один екземпляр на процес: Next.js може завантажити модуль у кількох бандлах (сторінки, server actions),
// тому посилання зберігається в globalThis, а не в змінній модуля.
const globalForDb = globalThis as unknown as { finDb?: Db };

/**
 * Підключення до PostgreSQL у Neon. Створюється ліниво, при першому запиті,
 * тож `next build` не потребує доступу до бази. Усі дані живуть у хмарі — на комп'ютері нічого не зберігається.
 */
export function getDb(): Db {
  if (!globalForDb.finDb) {
    const url = process.env.DATABASE_URL;
    if (!url || !/^postgres(ql)?:\/\//.test(url)) {
      throw new Error('DATABASE_URL не задано або це не адреса PostgreSQL. Вкажіть рядок підключення Neon у файлі .env');
    }
    globalForDb.finDb = drizzle({ client: neon(url), schema }) as unknown as Db;
  }
  return globalForDb.finDb;
}
