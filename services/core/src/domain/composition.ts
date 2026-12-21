import { CachedRatesProvider, RatesService } from '@fin/shared/rates';
import type { Db } from '../../database/drizzle';
import { createAccountsService } from './accounts/accounts.service';
import { createAnalyticsService } from './analytics/analytics.service';
import { createBudgetsService } from './budgets/budgets.service';
import { createCategoriesService } from './categories/categories.service';
import { EventBus } from './events/event-bus';
import { createGoalsService } from './goals/goals.service';
import { createImportService } from './import/import.service';
import type { IntegrationPorts } from './ports';
import { createRecurringService } from './recurring/recurring.service';
import { ReportBuilder } from './reports/report.builder';
import { createTransactionsService } from './transactions/transactions.service';
import { createUploadsService } from './uploads/uploads.service';
import { createUsersService } from './users/users.service';

/*
 * Композиційний корінь (Composition Root) і впровадження залежностей (Dependency Injection).
 *
 * Тут і лише тут вирішується, хто від кого залежить: сервіси отримують залежності
 * через параметри фабрик і не створюють їх самі. Тому той самий код працює з Neon у сервісі NestJS,
 * у скриптах міграцій і з PGlite та модулями інтеграцій, викликаними напряму, у тестах.
 */

export type Infrastructure = {
  /** Зовнішній світ: у робочому режимі — HTTP-клієнт сервісу інтеграцій. */
  integrations: IntegrationPorts;
  /** Годинник (у тестах — фіксована дата). */
  today?: () => string;
};

export function buildServices(db: Db, infra: Infrastructure) {
  const events = new EventBus();
  const { integrations, today } = infra;
  // Proxy: курси з сервісу інтеграцій кешуються ще й тут, щоб дашборд не робив десятки HTTP-запитів
  const rates = new RatesService(new CachedRatesProvider(integrations.rates, 1000 * 60 * 10));

  const categories = createCategoriesService(db);
  const accounts = createAccountsService(db, { rates, today });
  const transactions = createTransactionsService(db, {
    rates, categories, accounts, events,
  });
  const goals = createGoalsService(db, { accounts });
  const budgets = createBudgetsService(db, { categories });
  const recurring = createRecurringService(db, {
    accounts, categories, transactions, today,
  });
  const analytics = createAnalyticsService(db, {
    budgets, goals, rates, accounts, recurring,
  });
  const users = createUsersService(db, { categories, accounts, transactions });
  const imports = createImportService(db, {
    accounts, categories, transactions, statements: integrations.statements,
  });
  const uploads = createUploadsService(integrations.storage);
  const reports = () => new ReportBuilder(db, { analytics, accounts });
  const renderer = integrations.reports;

  // Підписники доменних подій (Observer)
  events.on('transaction.created', (e) => accounts.handleRoundUp(e));

  return {
    events,
    categories,
    accounts,
    transactions,
    goals,
    budgets,
    recurring,
    analytics,
    users,
    imports,
    uploads,
    reports,
    renderer,
    rates,
  };
}

export type Services = ReturnType<typeof buildServices>;
