import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema';

/** Тип БД, спільний для Neon (прод) і PGlite (локально й у тестах): сервіси не залежать від драйвера. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Один екземпляр на процес: Next.js може завантажити модуль у кількох бандлах (сторінки, server actions),
// тому посилання зберігається в globalThis, а не в змінній модуля.
const globalForDb = globalThis as unknown as { finDb?: Db };

/**
 * Лінива ініціалізація: підключення створюється при першому запиті, а не під час імпорту
 * (у v1 відсутній DATABASE_URL ламав навіть `next build`).
 *
 * DATABASE_URL=pglite:./.data — вбудований Postgres у папці проєкту, без Neon і без інтернету.
 * Зручно для локальної розробки та демонстрації на захисті.
 */
export function getDb(): Db {
  if (!globalForDb.finDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL не задано. Додайте його у файл .env');

    if (url.startsWith('pglite:')) {
      /* eslint-disable @typescript-eslint/no-var-requires, global-require */
      const { mkdirSync } = require('node:fs');
      const { PGlite } = require('@electric-sql/pglite');
      const { drizzle: drizzlePglite } = require('drizzle-orm/pglite');
      /* eslint-enable @typescript-eslint/no-var-requires, global-require */
      const dir = url.slice('pglite:'.length);
      mkdirSync(dir, { recursive: true });
      globalForDb.finDb = drizzlePglite(new PGlite(dir), { schema }) as Db;
    } else {
      globalForDb.finDb = drizzle({ client: neon(url), schema }) as unknown as Db;
    }
  }
  return globalForDb.finDb!;
}
