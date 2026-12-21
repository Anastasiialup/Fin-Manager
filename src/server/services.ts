import type { Db } from '../../database/drizzle';
import { createAnalyticsService } from './modules/analytics/analytics.service';
import { createBudgetsService } from './modules/budgets/budgets.service';
import { createCategoriesService } from './modules/categories/categories.service';
import { createGoalsService } from './modules/goals/goals.service';
import type { RatesService } from './modules/rates/rates.service';
import { createTransactionsService } from './modules/transactions/transactions.service';
import { createUploadsService, type ImageStorage } from './modules/uploads/uploads.service';
import { createUsersService } from './modules/users/users.service';

/*
 * Граф сервісів. Сюди передаються інфраструктурні залежності (БД, курси, сховище файлів),
 * тому той самий код працює в Next.js (container.ts), у скриптах і в тестах з PGlite.
 */

export function buildServices(db: Db, infra: { rates: RatesService; storage: ImageStorage }) {
  const categories = createCategoriesService(db);
  const transactions = createTransactionsService(db, { rates: infra.rates, categories });
  const goals = createGoalsService(db);
  const budgets = createBudgetsService(db, { categories });
  const analytics = createAnalyticsService(db, { budgets, goals, rates: infra.rates });
  const users = createUsersService(db, { categories, transactions });
  const uploads = createUploadsService(infra.storage);
  return {
    categories, transactions, goals, budgets, analytics, users, uploads, rates: infra.rates,
  };
}

export type Services = ReturnType<typeof buildServices>;

