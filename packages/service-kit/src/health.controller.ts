import { Controller, Get } from '@nestjs/common';
import { Public } from './auth';

/** Перевірка стану сервісу (для шлюзу, хостингу і запуску в режимі розробки). */
export function healthController(service: string) {
  @Controller('health')
  class HealthController {
    @Public()
    @Get()
    health() {
      return { service, status: 'ok', time: new Date().toISOString() };
    }
  }
  return HealthController;
}
