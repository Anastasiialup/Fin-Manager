import { healthController } from '@fin/service-kit/health.controller';
import type { RatesService } from '@fin/shared/rates';
import { Module, type DynamicModule } from '@nestjs/common';
import { ImageKitStorage } from './images/imagekit.storage';
import { ImagesController } from './images/images.controller';
import { RatesController } from './rates/rates.controller';
import { createRatesService } from './rates/rates.providers';
import { ReportsController } from './reports/reports.controller';
import { MonobankClient } from './statements/monobank';
import { StatementsController } from './statements/statements.controller';
import { MONOBANK, RATES, STORAGE } from './tokens';

/*
 * Сервіс інтеграцій: усе, що працює із зовнішніми системами (exchangerate-api, Monobank, ImageKit)
 * і з форматами файлів (CSV-виписки, PDF/CSV-звіти). Бази даних не має; стан — лише кеш курсів.
 */

export type IntegrationsOverrides = {
  rates?: RatesService;
  monobank?: MonobankClient;
  storage?: Pick<ImageKitStorage, 'upload'>;
};

@Module({})
export class IntegrationsModule {
  static register(overrides: IntegrationsOverrides = {}): DynamicModule {
    return {
      module: IntegrationsModule,
      controllers: [healthController('integrations'), RatesController, StatementsController, ReportsController, ImagesController],
      providers: [
        { provide: RATES, useValue: overrides.rates ?? createRatesService() },
        { provide: MONOBANK, useValue: overrides.monobank ?? new MonobankClient() },
        { provide: STORAGE, useValue: overrides.storage ?? new ImageKitStorage() },
      ],
    };
  }
}
