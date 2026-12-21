import 'reflect-metadata';
import { serviceSecret, type ServiceName } from '@fin/shared/service-auth';
import { type DynamicModule, type INestApplication, type Type } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { json, type NextFunction, type Request, type Response } from 'express';
import { ServiceAuthGuard } from './auth';
import { AllErrorsFilter, toErrorBody } from './error.filter';

export type ServiceOptions = {
  /** Які сервіси можуть викликати цей. */
  callers: ServiceName[];
  /** Чи потрібен id користувача в токені за замовчуванням. */
  requireUser: boolean;
  bodyLimit?: string;
};

/** Спільне налаштування Nest-застосунку для всіх сервісів «Фін». */
export function configureService(app: INestApplication, options: ServiceOptions, env = process.env) {
  app.use(json({ limit: options.bodyLimit ?? '12mb' }));
  // помилки розбору тіла (завеликий чи некоректний JSON) — у тому самому форматі
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (!err) return next();
    const { status, body } = toErrorBody(err);
    return res.status(status === 500 ? 400 : status).json(status === 500 ? { error: { code: 'BAD_REQUEST', message: 'Тіло запиту має бути коректним JSON' } } : body);
  });
  app.useGlobalFilters(new AllErrorsFilter());
  app.useGlobalGuards(new ServiceAuthGuard(app.get(Reflector), {
    secret: serviceSecret(env), callers: options.callers, requireUser: options.requireUser,
  }));
  app.enableShutdownHooks();
  return app;
}

export async function startService(module: Type | DynamicModule, name: string, port: number, options: ServiceOptions) {
  const app = await NestFactory.create(module, { bodyParser: false, logger: ['error', 'warn'] });
  configureService(app, options);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`✓ ${name}: http://localhost:${port}`);
  return app;
}
