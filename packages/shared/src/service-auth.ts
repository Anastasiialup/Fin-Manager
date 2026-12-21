import { jwtVerify, SignJWT } from 'jose';
import { AppError } from './errors';

/*
 * Довіра між сервісами.
 *
 * Користувач входить лише у фронтенд-шлюз (Auth.js). Шлюз на кожен запит підписує короткий токен
 * (5 хв, HS256) з id користувача і передає його основному сервісу. Основний сервіс так само підписує
 * токени для сервісу інтеграцій. Жоден сервіс не довіряє id з тіла запиту чи URL — лише підписаному токену.
 */

export type ServiceName = 'web' | 'core';

export type ServiceClaims = {
  /** Хто викликає. */
  svc: ServiceName;
  /** Id користувача, від імені якого виконується запит (немає для службових викликів). */
  userId?: number;
};

const ISSUER = 'fin';
const AUDIENCE = 'fin-services';

export function serviceSecret(env: Record<string, string | undefined> = process.env): Uint8Array {
  const secret = env.SERVICE_SECRET || env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('Не задано SERVICE_SECRET або AUTH_SECRET (щонайменше 16 символів) — сервіси не зможуть довіряти одне одному');
  }
  return new TextEncoder().encode(secret);
}

export async function signServiceToken(claims: ServiceClaims, secret: Uint8Array, ttl = '5m'): Promise<string> {
  const jwt = new SignJWT({ svc: claims.svc })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(ttl);
  if (claims.userId !== undefined) jwt.setSubject(String(claims.userId));
  return jwt.sign(secret);
}

export async function verifyServiceToken(token: string, secret: Uint8Array): Promise<ServiceClaims> {
  try {
    const { payload } = await jwtVerify(token, secret, { issuer: ISSUER, audience: AUDIENCE, algorithms: ['HS256'] });
    const svc = payload.svc as ServiceName;
    if (svc !== 'web' && svc !== 'core') throw new Error('unknown caller');
    const userId = payload.sub ? Number(payload.sub) : undefined;
    if (userId !== undefined && (!Number.isInteger(userId) || userId <= 0)) throw new Error('bad subject');
    return { svc, userId };
  } catch {
    throw new AppError(401, 'UNAUTHORIZED', 'Потрібна авторизація');
  }
}
