import { NextRequest, NextResponse } from 'next/server';
import { z, ZodError, type ZodType } from 'zod';
import { AppError, badRequest, unauthorized } from './errors';

/*
 * Обгортка для всіх захищених API-маршрутів.
 *
 * У v1 middleware не перевіряв /api/*, а маршрути брали userId з тіла запиту чи URL —
 * тож будь-хто міг читати й змінювати чужі дані. Тепер:
 *  - ідентифікатор користувача береться ЛИШЕ із сесії;
 *  - без сесії маршрут повертає 401 ще до виконання бізнес-логіки;
 *  - помилки валідації і доменні помилки перетворюються на єдиний формат JSON;
 *  - непередбачені помилки логуються на сервері, а клієнт бачить загальне повідомлення.
 */

export type UserResolver = () => Promise<number | null>;

export type HandlerContext<P> = {
  req: NextRequest;
  userId: number;
  params: P;
};

type RouteContext<P> = { params: Promise<P> };

export type ErrorBody = {
  error: { code: string; message: string; details?: unknown };
};

export function toErrorResponse(err: unknown): NextResponse<ErrorBody> {
  if (err instanceof AppError) {
    return NextResponse.json(
      { error: { code: err.code, message: err.message, details: err.details } },
      { status: err.status },
    );
  }
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return NextResponse.json(
      { error: { code: 'VALIDATION_ERROR', message: 'Дані не пройшли перевірку', details } },
      { status: 422 },
    );
  }
  // eslint-disable-next-line no-console
  console.error('[api] unexpected error', err);
  return NextResponse.json(
    { error: { code: 'INTERNAL', message: 'Внутрішня помилка сервера' } },
    { status: 500 },
  );
}

export class Created<T> {
  constructor(public readonly body: T) {}
}
export const created = <T>(body: T) => new Created(body);

export function createAuthedHandler(resolveUser: UserResolver) {
  return function authed<P = Record<string, string>>(
    fn: (ctx: HandlerContext<P>) => Promise<unknown>,
  ) {
    return async (req: NextRequest, context: RouteContext<P>) => {
      try {
        const userId = await resolveUser();
        if (!userId) throw unauthorized();

        const params = (context?.params ? await context.params : {}) as P;
        const result = await fn({ req, userId, params });

        if (result instanceof Response) return result;
        if (result instanceof Created) return NextResponse.json(result.body, { status: 201 });
        if (result === undefined) return new NextResponse(null, { status: 204 });
        return NextResponse.json(result);
      } catch (err) {
        return toErrorResponse(err);
      }
    };
  };
}

export async function parseBody<S extends ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw badRequest('Тіло запиту має бути коректним JSON');
  }
  return schema.parse(json);
}

export function parseQuery<S extends ZodType>(req: NextRequest, schema: S): z.output<S> {
  const raw: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((value, key) => {
    if (value !== '') raw[key] = value;
  });
  return schema.parse(raw);
}

export const idParam = z.object({ id: z.coerce.number().int().positive() });

export function parseId(params: unknown): number {
  const parsed = idParam.safeParse(params);
  if (!parsed.success) throw badRequest('Некоректний ідентифікатор');
  return parsed.data.id;
}
