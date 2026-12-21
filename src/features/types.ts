// Типи відповідей API для клієнта (лише типи — серверний код у бандл не потрапляє)
export type { CategoryDto } from 'server/modules/categories/categories.service';
export type { TransactionDto, TransactionsPage } from 'server/modules/transactions/transactions.service';
export type { GoalDto, ContributionDto } from 'server/modules/goals/goals.service';
export type { BudgetView } from 'server/modules/budgets/budgets.service';
export type { ProfileDto } from 'server/modules/users/users.service';
export type { DashboardData, YearReport } from 'server/modules/analytics/analytics.service';
export type { AccountDto, TransferDto } from 'server/modules/accounts/accounts.service';
export type { RecurringDto } from 'server/modules/recurring/recurring.service';
export type { PreviewRow } from 'server/modules/import/types';
export type { MonobankAccount } from 'server/modules/import/sources/monobank';
export type { CashflowPoint } from 'server/modules/analytics/analytics.calc';
