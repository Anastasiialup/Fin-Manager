import { neon } from '@neondatabase/serverless';
import type { SqlExecutor } from '../database/migrator';

/** Виконавець SQL для скриптів міграції: HTTP-драйвер Neon, кожна міграція — одна транзакція. */
export function createExecutor(url: string): SqlExecutor {
  const sql = neon(url);
  return {
    query: async (text, params = []) => (await sql.query(text, params)) as never,
    transaction: async (statements) => {
      await sql.transaction(statements.map((s) => sql.query(s.text, s.params ?? [])));
    },
  };
}
