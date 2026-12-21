import 'server-only';
import { signServiceToken, serviceSecret } from '@fin/shared/service-auth';

/*
 * Клієнт сервісів для шлюзу (фронтенд-сервера Next.js).
 *
 * Шлюз — єдиний, хто знає сесію користувача (Auth.js). На кожен запит до сервісу він
 * підписує короткий токен з id користувача (або службовий, без користувача — для входу й реєстрації).
 * Адреси сервісів задаються змінними CORE_URL та INTEGRATIONS_URL; локально — порти 4000 і 4100.
 */

export type ServiceName = 'core' | 'integrations';

/** Маршрутизація шлюзу: перший сегмент шляху → сервіс (курси валют — сервіс інтеграцій, решта — основний). */
export const ROUTES: Record<string, ServiceName> = {
  rates: 'integrations',
};

export function serviceFor(path: string[]): ServiceName {
  return ROUTES[path[0]] ?? 'core';
}

export function serviceUrl(service: ServiceName, env: Record<string, string | undefined> = process.env): string {
  const url = service === 'core'
    ? env.CORE_URL || 'http://localhost:4000'
    : env.INTEGRATIONS_URL || 'http://localhost:4100';
  return url.replace(/\/+$/, '');
}

export class ServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ServiceError';
  }
}

export const SERVICE_UNAVAILABLE = {
  code: 'SERVICE_UNAVAILABLE',
  message: 'Сервер тимчасово недоступний. Якщо ви запускаєте проєкт локально, перевірте, що виконано npm run dev.',
};

type CallOptions = {
  userId?: number;
  method?: string;
  headers?: Record<string, string>;
  body?: BodyInit | null;
  timeoutMs?: number;
};

/** Сирий запит до сервісу з підписаним токеном. Мережеві збої перетворюються на ServiceError 503. */
export async function callService(service: ServiceName, path: string, opts: CallOptions = {}): Promise<Response> {
  const token = await signServiceToken({ svc: 'web', userId: opts.userId }, serviceSecret());
  try {
    return await fetch(`${serviceUrl(service)}${path}`, {
      method: opts.method ?? 'GET',
      headers: { ...opts.headers, Authorization: `Bearer ${token}` },
      body: opts.body ?? undefined,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
    });
  } catch {
    throw new ServiceError(503, SERVICE_UNAVAILABLE.code, SERVICE_UNAVAILABLE.message);
  }
}

/** JSON-запит до основного сервісу (для серверних компонентів і входу). */
export async function core<T>(path: string, opts: { userId?: number; method?: string; body?: unknown } = {}): Promise<T> {
  const res = await callService('core', path, {
    userId: opts.userId,
    method: opts.method,
    headers: opts.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ServiceError(
      res.status,
      data?.error?.code ?? 'SERVICE_ERROR',
      data?.error?.message ?? 'Не вдалося виконати запит',
      data?.error?.details,
    );
  }
  return data as T;
}
