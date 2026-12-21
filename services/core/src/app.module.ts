import { healthController } from '@fin/service-kit/health.controller';
import { Module, type DynamicModule } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AccountsController, TransactionsController, TransfersController } from './api/money.controllers';
import { AnalyticsController, BudgetsController, CategoriesController, GoalsController, RecurringController, ReportsController } from './api/planning.controllers';
import { ImportController, InternalAuthController, ProfileController, RulesController, UploadsController } from './api/user.controllers';
import type { Services } from './domain/composition';
import { RecurringScheduler } from './scheduler';
import { DOMAIN } from './tokens';

/*
 * Основний сервіс: користувачі, рахунки, операції, планування й аналітика.
 * Єдиний сервіс з доступом до бази даних. Доменні сервіси збираються в композиційному корені
 * (domain/composition.ts) і передаються контролерам через токен DOMAIN.
 */

export const CONTROLLERS = [
  healthController('core'),
  AccountsController, TransfersController, TransactionsController,
  CategoriesController, BudgetsController, GoalsController, RecurringController, AnalyticsController, ReportsController,
  ProfileController, ImportController, RulesController, UploadsController, InternalAuthController,
];

@Module({})
export class CoreModule {
  static register(services: Services, options: { scheduler?: boolean } = {}): DynamicModule {
    const scheduler = options.scheduler ?? true;
    return {
      module: CoreModule,
      imports: scheduler ? [ScheduleModule.forRoot()] : [],
      controllers: CONTROLLERS,
      providers: [
        { provide: DOMAIN, useValue: services },
        ...(scheduler ? [RecurringScheduler] : []),
      ],
    };
  }
}
