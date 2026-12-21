import type { Db } from '../../database/drizzle';
import { EventBus } from './events/event-bus';
import { createAccountsService } from './modules/accounts/accounts.service';
import { createAnalyticsService } from './modules/analytics/analytics.service';
import { createBudgetsService } from './modules/budgets/budgets.service';
import { createCategoriesService } from './modules/categories/categories.service';
import { createGoalsService } from './modules/goals/goals.service';
import { createImportService } from './modules/import/import.service';
import { MonobankClient } from './modules/import/sources/monobank';
import type { RatesService } from './modules/rates/rates.service';
import { createRecurringService } from './modules/recurring/recurring.service';
import { ReportBuilder } from './modules/reports/report.builder';
import { createTransactionsService } from './modules/transactions/transactions.service';
import { createUploadsService, type ImageStorage } from './modules/uploads/uploads.service';
import { createUsersService } from './modules/users/users.service';

/*
 * Композиційний корінь (Composition Root) і впровадження залежностей (Dependency Injection).
 *
 * Тут і лише тут вирішується, хто від кого залежить: сервіси отримують залежності
 * через параметри фабрик і не створюють їх самі. Тому той самий код працює з Neon у Next.js,
 * зі скриптами міграцій і з PGlite та фейковими курсами в тестах.
 */

export type Infrastructure = {
  rates: RatesService;
  storage: ImageStorage;
  monobank?: MonobankClient;
  today?: () => string;
};

export function buildServices(db: Db, infra: Infrastructure) {
  const events = new EventBus();
  const { rates, today } = infra;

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
    accounts, categories, transactions, monobank: infra.monobank ?? new MonobankClient(),
  });
  const uploads = createUploadsService(infra.storage);
  const reports = () => new ReportBuilder(db, { analytics, accounts });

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
    rates,
  };
}

export type Services = ReturnType<typeof buildServices>;
