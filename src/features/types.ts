/*
 * Типи відповідей API для інтерфейсу. Лише типи (import type): фронтенд не містить коду сервісів,
 * а TypeScript перевіряє, що інтерфейс і основний сервіс говорять тією самою мовою.
 */
export type { CategoryDto } from '@core/domain/categories/categories.service';
export type { TransactionDto, TransactionsPage } from '@core/domain/transactions/transactions.service';
export type { GoalDto, ContributionDto } from '@core/domain/goals/goals.service';
export type { BudgetView } from '@core/domain/budgets/budgets.service';
export type { ProfileDto } from '@core/domain/users/users.service';
export type { DashboardData, YearReport } from '@core/domain/analytics/analytics.service';
export type { AccountDto, TransferDto } from '@core/domain/accounts/accounts.service';
export type { RecurringDto } from '@core/domain/recurring/recurring.service';
export type { PreviewRow } from '@core/domain/import/types';
export type { CashflowPoint, Insight } from '@core/domain/analytics/analytics.calc';
export type { CategoryTotal, MonobankAccount } from '@fin/shared/contracts';
