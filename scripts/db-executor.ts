import { mkdirSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import type { SqlExecutor } from '../database/migrator';

/** Виконавець SQL для скриптів: Neon за звичайним URL або PGlite за адресою pglite:./папка. */
export async function createExecutor(url: string): Promise<{ exec: SqlExecutor; close: () => Promise<void> }> {
  if (url.startsWith('pglite:')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const dir = url.slice('pglite:'.length);
    mkdirSync(dir, { recursive: true });
    const pg = new PGlite(dir);
    return {
      exec: {
        query: async (text, params) => (await pg.query(text, params as unknown[])).rows as never,
        transaction: async (statements) => {
          await pg.transaction(async (tx) => {
            for (const s of statements) {
              // eslint-disable-next-line no-await-in-loop
              await tx.query(s.text, s.params as unknown[]);
            }
          });
        },
      },
      close: () => pg.close(),
    };
  }
  const sql = neon(url);
  return {
    exec: {
      query: async (text, params = []) => (await sql.query(text, params)) as never,
      transaction: async (statements) => {
        await sql.transaction(statements.map((s) => sql.query(s.text, s.params ?? [])));
      },
    },
    close: async () => {},
  };
}
