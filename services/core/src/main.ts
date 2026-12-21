import 'reflect-metadata';
import { resolve } from 'node:path';
import { startService } from '@fin/service-kit/bootstrap';
import { loadEnv, portFrom } from '@fin/service-kit/env';
import { serviceSecret } from '@fin/shared/service-auth';
import { getDb } from '../database/drizzle';
import { CoreModule } from './app.module';
import { buildServices } from './domain/composition';
import { IntegrationsClient } from './integrations/integrations.client';

loadEnv(resolve(__dirname, '..'));

async function main() {
  // Композиційний корінь процесу: справжня БД (Neon) і HTTP-клієнт сервісу інтеграцій
  const integrations = new IntegrationsClient(
    process.env.INTEGRATIONS_URL ?? 'http://localhost:4100',
    serviceSecret(),
  );
  const services = buildServices(getDb(), { integrations });
  await startService(CoreModule.register(services), 'core', portFrom(process.env, 'CORE_PORT', 4000), {
    callers: ['web'],
    requireUser: true,
  });
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Основний сервіс не запустився:', err instanceof Error ? err.message : err);
  process.exit(1);
});
