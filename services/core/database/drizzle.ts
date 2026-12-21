import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema';

/** Тип БД, спільний для Neon (основний сервіс) і PGlite (автотести): домен не залежить від драйвера. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Один екземпляр на процес (зберігається в globalThis, щоб перезапуск модуля в режимі розробки не створював нових підключень).
const globalForDb = globalThis as unknown as { finDb?: Db };

/**
 * Підключення до PostgreSQL у Neon. Створюється ліниво, при першому запиті.
 * З базою працює лише основний сервіс: фронтенд і сервіс інтеграцій її не бачать. Усі дані живуть у хмарі — на комп'ютері нічого не зберігається.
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
