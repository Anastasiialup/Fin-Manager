import { relations, sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

/*
 * Схема БД v2 (після реінжинірингу).
 *
 * Ключові відмінності від v1:
 *  - дата операції зберігається як DATE (`occurredOn`) замість пари month(varchar) + year;
 *  - у кожного користувача є базова валюта, а кожна операція зберігає суму, переведену в неї
 *    (`amountBase`) і курс, за яким це зроблено (`rate`), тож агрегати більше не змішують валюти;
 *  - «заощадження» — це прапорець категорії `isSavings`, а не порівняння назви з рядком;
 *  - додано бюджети (Budget) та внески до цілей (GoalContribution);
 *  - зовнішні ключі мають правила ON DELETE, додано індекси під типові запити та CHECK-обмеження.
 */

export const recordTypeEnum = pgEnum('RecordType', ['income', 'expense']);
export const goalStatusEnum = pgEnum('GoalStatus', ['not_completed', 'achieved']);
export const accountTypeEnum = pgEnum('AccountType', ['card', 'cash', 'deposit', 'jar']);
export const recurringFrequencyEnum = pgEnum('RecurringFrequency', ['weekly', 'monthly', 'yearly']);
export const transferKindEnum = pgEnum('TransferKind', ['manual', 'roundup', 'goal']);

const money = (name: string) => numeric(name, { precision: 14, scale: 2 });

export const users = pgTable('User', {
  id: serial('id').primaryKey(),
  username: varchar('username', { length: 255 }).unique().notNull(),
  email: varchar('email', { length: 255 }).unique().notNull(),
  // null для користувачів, що входять лише через OAuth
  password: varchar('password', { length: 255 }),
  profileImage: varchar('profileImage', { length: 500 }),
  baseCurrency: varchar('baseCurrency', { length: 3 }).notNull().default('UAH'),
  createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
});

/*
 * Рахунок: картка, готівка, депозит або скарбничка (jar).
 * Скарбничка може бути заблокована («недоторкані кошти») і отримувати заокруглення
 * з витрат обраного рахунку — як «банка» в Monobank.
 */
export const accounts = pgTable('Account', {
  id: serial('id').primaryKey(),
  userId: integer('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 80 }).notNull(),
  type: accountTypeEnum('type').notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  color: varchar('color', { length: 20 }).notNull().default('#1d4734'),
  openingBalance: money('openingBalance').notNull().default('0'),
  archived: boolean('archived').notNull().default(false),
  targetAmount: money('targetAmount'),
  isLocked: boolean('isLocked').notNull().default(false),
  lockedUntil: date('lockedUntil', { mode: 'string' }),
  roundUpStep: integer('roundUpStep'),
  roundUpSourceId: integer('roundUpSourceId').references((): AnyPgColumn => accounts.id, { onDelete: 'set null' }),
  createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('Account_userId_idx').on(t.userId),
]);

export const categories = pgTable('Category', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  type: recordTypeEnum('type').notNull(),
  color: varchar('color', { length: 50 }).notNull(),
  isSavings: boolean('isSavings').notNull().default(false),
  userId: integer('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('Category_userId_idx').on(t.userId),
]);

export const financialRecords = pgTable('FinancialRecord', {
  id: serial('id').primaryKey(),
  userId: integer('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  amount: money('amount').notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  // сума в базовій валюті користувача на момент створення/редагування запису
  amountBase: money('amountBase').notNull(),
  rate: numeric('rate', { precision: 18, scale: 8 }).notNull().default('1'),
  description: text('description'),
  type: recordTypeEnum('type').notNull(),
  categoryId: integer('categoryId').references(() => categories.id, { onDelete: 'set null' }),
  attachment: varchar('attachment', { length: 500 }),
  occurredOn: date('occurredOn', { mode: 'string' }).notNull(),
  accountId: integer('accountId').notNull().references(() => accounts.id, { onDelete: 'restrict' }),
  // manual | recurring | monobank | csv
  source: varchar('source', { length: 20 }).notNull().default('manual'),
  // ідентифікатор у джерелі (банк, регулярний платіж) — захищає від повторного імпорту
  externalId: varchar('externalId', { length: 120 }),
  // eslint-disable-next-line @typescript-eslint/no-use-before-define -- таблиці посилаються одна на одну
  recurringRuleId: integer('recurringRuleId').references((): AnyPgColumn => recurringRules.id, { onDelete: 'set null' }),
  createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('FinancialRecord_user_date_idx').on(t.userId, t.occurredOn),
  index('FinancialRecord_accountId_idx').on(t.accountId),
  uniqueIndex('FinancialRecord_user_external_uq').on(t.userId, t.externalId),
  index('FinancialRecord_categoryId_idx').on(t.categoryId),
  check('FinancialRecord_amount_positive', sql`${t.amount} > 0`),
]);

export const goals = pgTable('Goal', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),
  price: money('price').notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  status: goalStatusEnum('status').notNull().default('not_completed'),
  photo: varchar('photo', { length: 500 }),
  targetDate: date('targetDate', { mode: 'string' }),
  achievedAt: timestamp('achievedAt', { withTimezone: true }),
  userId: integer('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  jarAccountId: integer('jarAccountId').references(() => accounts.id, { onDelete: 'set null' }),
  createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('Goal_userId_idx').on(t.userId),
  check('Goal_price_positive', sql`${t.price} > 0`),
]);

export const goalContributions = pgTable('GoalContribution', {
  id: serial('id').primaryKey(),
  goalId: integer('goalId').notNull().references(() => goals.id, { onDelete: 'cascade' }),
  // сума внеску у валюті цілі
  amount: money('amount').notNull(),
  note: varchar('note', { length: 255 }),
  createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('GoalContribution_goalId_idx').on(t.goalId),
  check('GoalContribution_amount_nonzero', sql`${t.amount} <> 0`),
]);

export const budgets = pgTable('Budget', {
  id: serial('id').primaryKey(),
  userId: integer('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  categoryId: integer('categoryId').notNull().references(() => categories.id, { onDelete: 'cascade' }),
  // місячний ліміт у базовій валюті користувача
  monthlyLimit: money('monthlyLimit').notNull(),
  createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex('Budget_user_category_uq').on(t.userId, t.categoryId),
  check('Budget_limit_positive', sql`${t.monthlyLimit} > 0`),
]);

export const transfers = pgTable('Transfer', {
  id: serial('id').primaryKey(),
  userId: integer('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  fromAccountId: integer('fromAccountId').notNull().references(() => accounts.id, { onDelete: 'restrict' }),
  toAccountId: integer('toAccountId').notNull().references(() => accounts.id, { onDelete: 'restrict' }),
  amount: money('amount').notNull(), // у валюті рахунку-джерела
  amountTo: money('amountTo').notNull(), // у валюті рахунку-отримувача
  rate: numeric('rate', { precision: 18, scale: 8 }).notNull().default('1'),
  kind: transferKindEnum('kind').notNull().default('manual'),
  note: varchar('note', { length: 255 }),
  occurredOn: date('occurredOn', { mode: 'string' }).notNull(),
  sourceRecordId: integer('sourceRecordId').references(() => financialRecords.id, { onDelete: 'set null' }),
  createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('Transfer_user_date_idx').on(t.userId, t.occurredOn),
  check('Transfer_amount_positive', sql`${t.amount} > 0 AND ${t.amountTo} > 0`),
  check('Transfer_distinct_accounts', sql`${t.fromAccountId} <> ${t.toAccountId}`),
]);

export const recurringRules = pgTable('RecurringRule', {
  id: serial('id').primaryKey(),
  userId: integer('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  accountId: integer('accountId').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  categoryId: integer('categoryId').references(() => categories.id, { onDelete: 'set null' }),
  type: recordTypeEnum('type').notNull(),
  amount: money('amount').notNull(),
  description: varchar('description', { length: 255 }).notNull(),
  frequency: recurringFrequencyEnum('frequency').notNull(),
  interval: integer('interval').notNull().default(1),
  startOn: date('startOn', { mode: 'string' }).notNull(),
  nextRunOn: date('nextRunOn', { mode: 'string' }).notNull(),
  endsOn: date('endsOn', { mode: 'string' }),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('RecurringRule_due_idx').on(t.active, t.nextRunOn),
]);

export const categoryRules = pgTable('CategoryRule', {
  id: serial('id').primaryKey(),
  userId: integer('userId').notNull().references(() => users.id, { onDelete: 'cascade' }),
  pattern: varchar('pattern', { length: 100 }).notNull(),
  categoryId: integer('categoryId').notNull().references(() => categories.id, { onDelete: 'cascade' }),
  createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index('CategoryRule_userId_idx').on(t.userId),
]);

export const userRelations = relations(users, ({ many }) => ({
  records: many(financialRecords),
  goals: many(goals),
  categories: many(categories),
  budgets: many(budgets),
}));

export const recordRelations = relations(financialRecords, ({ one }) => ({
  user: one(users, { fields: [financialRecords.userId], references: [users.id] }),
  category: one(categories, { fields: [financialRecords.categoryId], references: [categories.id] }),
}));

export const categoryRelations = relations(categories, ({ one, many }) => ({
  user: one(users, { fields: [categories.userId], references: [users.id] }),
  records: many(financialRecords),
  budgets: many(budgets),
}));

export const goalRelations = relations(goals, ({ one, many }) => ({
  user: one(users, { fields: [goals.userId], references: [users.id] }),
  contributions: many(goalContributions),
}));

export const goalContributionRelations = relations(goalContributions, ({ one }) => ({
  goal: one(goals, { fields: [goalContributions.goalId], references: [goals.id] }),
}));

export const budgetRelations = relations(budgets, ({ one }) => ({
  user: one(users, { fields: [budgets.userId], references: [users.id] }),
  category: one(categories, { fields: [budgets.categoryId], references: [categories.id] }),
}));
