import { resolve } from 'node:path';
import { config } from 'dotenv';

/**
 * Змінні середовища: спершу власний .env сервісу (якщо є), потім спільний .env у корені проєкту.
 * На хостингу (Render, Vercel) змінні задаються в панелі, і файли не потрібні.
 * Уже задані змінні не перезаписуються.
 */
export function loadEnv(serviceDir: string) {
  config({ path: [resolve(serviceDir, '.env'), resolve(serviceDir, '../../.env.local'), resolve(serviceDir, '../../.env')] });
}

export function portFrom(env: Record<string, string | undefined>, name: string, fallback: number): number {
  const raw = env[name] ?? env.PORT;
  const port = Number(raw);
  return Number.isInteger(port) && port > 0 ? port : fallback;
}
