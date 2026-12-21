import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Services } from './domain/composition';
import { DOMAIN } from './tokens';

/**
 * Регулярні платежі: щодня о 00:05 за Києвом створюються операції, дата яких настала.
 * Раніше це робив cron Vercel через окремий маршрут з секретом; тепер — сам сервіс.
 * Повторний запуск безпечний: операції ідемпотентні (externalId «rec:<правило>:<дата>»).
 */
@Injectable()
export class RecurringScheduler {
  private readonly logger = new Logger('Recurring');

  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Cron('5 0 * * *', { name: 'materialize-recurring', timeZone: 'Europe/Kyiv' })
  async run() {
    const created = await this.s.recurring.materializeDue();
    if (created) this.logger.log(`створено операцій за регулярними платежами: ${created}`);
    return created;
  }
}
