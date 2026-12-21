import { AppError } from '@fin/shared/errors';
import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { ZodError } from 'zod';

/*
 * Єдиний формат помилок для всіх сервісів: { error: { code, message, details? } }.
 * Той самий формат, що був у v2, тож фронтенд показує повідомлення без змін.
 * Непередбачені помилки логуються, а клієнт бачить загальне повідомлення.
 */

export type ErrorBody = { error: { code: string; message: string; details?: unknown } };

const HTTP_CODES: Record<number, string> = {
  400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 405: 'METHOD_NOT_ALLOWED', 413: 'PAYLOAD_TOO_LARGE',
};

export function toErrorBody(err: unknown): { status: number; body: ErrorBody } {
  if (err instanceof AppError) {
    return { status: err.status, body: { error: { code: err.code, message: err.message, details: err.details } } };
  }
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return { status: 422, body: { error: { code: 'VALIDATION_ERROR', message: 'Дані не пройшли перевірку', details } } };
  }
  if (err instanceof HttpException) {
    const status = err.getStatus();
    const message = status === 404 ? 'Маршрут не знайдено' : err.message;
    return { status, body: { error: { code: HTTP_CODES[status] ?? 'HTTP_ERROR', message } } };
  }
  const status = (err as { status?: number; type?: string })?.type === 'entity.too.large' ? 413 : 500;
  if (status === 413) return { status, body: { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Запит завеликий' } } };
  return { status: 500, body: { error: { code: 'INTERNAL', message: 'Внутрішня помилка сервера' } } };
}

@Catch()
export class AllErrorsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(err: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<{ status(code: number): { json(body: unknown): void } }>();
    const { status, body } = toErrorBody(err);
    if (status >= 500) {
      // очікувані збої (зовнішній сервіс недоступний) — коротким рядком, непередбачені — зі стеком
      if (err instanceof AppError) this.logger.warn(`${err.code}: ${err.message}`);
      else this.logger.error(err instanceof Error ? err.stack ?? err.message : String(err));
    }
    res.status(status).json(body);
  }
}
