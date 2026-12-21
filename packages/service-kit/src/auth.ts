import { unauthorized } from '@fin/shared/errors';
import { verifyServiceToken, type ServiceClaims, type ServiceName } from '@fin/shared/service-auth';
import { createParamDecorator, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';

/*
 * Перевірка підписаного токена на кожному запиті до сервісу.
 * За замовчуванням маршрут вимагає токен від дозволеного сервісу-викликача
 * і (якщо requireUser) id користувача в ньому. Позначки:
 *  - @Public()   — без токена (перевірка стану сервісу);
 *  - @Internal() — службовий виклик без користувача (наприклад, перевірка пароля під час входу).
 */

const PUBLIC = 'fin:public';
const INTERNAL = 'fin:internal';

export const Public = () => SetMetadata(PUBLIC, true);
export const Internal = () => SetMetadata(INTERNAL, true);

type AuthedRequest = { headers: Record<string, string | string[] | undefined>; auth?: ServiceClaims };

export class ServiceAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly options: { secret: Uint8Array; callers: ServiceName[]; requireUser: boolean },
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw unauthorized();

    const claims = await verifyServiceToken(token, this.options.secret);
    if (!this.options.callers.includes(claims.svc)) throw unauthorized();

    const internal = this.reflector.getAllAndOverride<boolean>(INTERNAL, targets);
    if (this.options.requireUser && !internal && !claims.userId) throw unauthorized();

    req.auth = claims;
    return true;
  }
}

/** Id користувача з перевіреного токена. */
export const UserId = createParamDecorator((_: unknown, ctx: ExecutionContext): number => {
  const userId = ctx.switchToHttp().getRequest<AuthedRequest>().auth?.userId;
  if (!userId) throw unauthorized();
  return userId;
});
