import 'reflect-metadata';
import { resolve } from 'node:path';
import { startService } from '@fin/service-kit/bootstrap';
import { loadEnv, portFrom } from '@fin/service-kit/env';

loadEnv(resolve(__dirname, '..'));

async function main() {
  // модуль імпортується після loadEnv, щоб провайдери бачили змінні з .env
  const { IntegrationsModule } = await import('./app.module');
  await startService(IntegrationsModule.register(), 'integrations', portFrom(process.env, 'INTEGRATIONS_PORT', 4100), {
    callers: ['core', 'web'],
    requireUser: false,
  });
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Сервіс інтеграцій не запустився:', err instanceof Error ? err.message : err);
  process.exit(1);
});
