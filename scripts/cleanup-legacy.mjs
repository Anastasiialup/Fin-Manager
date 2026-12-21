/*
 * Прибирає файли версії 2 (моноліт), які в версії 3 переїхали в сервіси.
 * Запускається автоматично після npm install і перед npm run dev.
 * Видаляє лише перелічені нижче шляхи всередині проєкту; якщо їх уже немає — нічого не робить.
 */
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const LEGACY = [
  'src/server', // домен і БД → services/core
  'src/shared', // → packages/shared
  'database', // → services/core/database
  'assets', // шрифти PDF → services/integrations/assets
  'test/server',
  'test/shared',
  'test/helpers',
  'scripts/migrate.ts',
  'scripts/seed-demo.ts',
  'scripts/db-executor.ts',
  'drizzle.config.ts',
  'tsconfig.tsbuildinfo',
  '.data', // стара локальна база PGlite
];

// старі маршрути API: тепер усі запити проходять через шлюз src/app/api/[...path]
const KEEP_API = new Set(['[...path]', 'auth', 'session']);

const removed = [];
const remove = (rel) => {
  const path = join(root, rel);
  if (!existsSync(path)) return;
  rmSync(path, { recursive: true, force: true });
  removed.push(rel);
};

LEGACY.forEach(remove);
const api = join(root, 'src/app/api');
if (existsSync(api)) {
  for (const entry of readdirSync(api)) {
    if (!KEEP_API.has(entry)) remove(`src/app/api/${entry}`);
  }
}
if (removed.length) {
  remove('.next'); // кеш збірки зі старими маршрутами
  // eslint-disable-next-line no-console
  console.log(`[fin] прибрано файли версії 2: ${removed.join(', ')}`);
}
