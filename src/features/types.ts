// Типи відповідей API для клієнта (лише типи — серверний код у бандл не потрапляє)
export type { CategoryDto } from 'server/modules/categories/categories.service';
export type { TransactionDto, TransactionsPage } from 'server/modules/transactions/transactions.service';
export type { GoalDto, ContributionDto } from 'server/modules/goals/goals.service';
export type { BudgetView } from 'server/modules/budgets/budgets.service';
export type { ProfileDto } from 'server/modules/users/users.service';
export type { DashboardData, YearReport } from 'server/modules/analytics/analytics.service';
