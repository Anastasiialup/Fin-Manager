import { badRequest, notFound } from '@fin/shared/errors';
import { fromMinor } from '@fin/shared/money';
import { isoDateSchema, positiveMoneySchema, recordTypeSchema } from '@fin/shared/validation';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../../database/drizzle';
import { categories, categoryRules } from '../../../database/schema';
import type { AccountsService } from '../accounts/accounts.service';
import type { CategoriesService } from '../categories/categories.service';
import type { StatementSource } from '../ports';
import type { TransactionsService } from '../transactions/transactions.service';
import { buildCategorizer, type CategorizeContext } from './categorizer';
import type { PreviewRow, StatementRow } from './types';

export const monobankAccountsSchema = z.object({ token: z.string().trim().min(10, 'Вкажіть токен') });

export const monobankPreviewSchema = monobankAccountsSchema.extend({
  monoAccountId: z.string().min(1),
  from: isoDateSchema,
  to: isoDateSchema,
  accountId: z.number().int().positive(),
});

export const csvPreviewSchema = z.object({
  accountId: z.number().int().positive(),
  content: z.string().min(10, 'Файл порожній').max(5_000_000, 'Файл завеликий (до 5 МБ)'),
});

export const commitSchema = z.object({
  accountId: z.number().int().positive(),
  source: z.enum(['monobank', 'csv']),
  rows: z.array(z.object({
    externalId: z.string().min(3).max(120),
    occurredOn: isoDateSchema,
    type: recordTypeSchema,
    amount: positiveMoneySchema,
    description: z.string().max(500),
    categoryId: z.number().int().positive().nullable(),
  })).min(1, 'Оберіть хоча б одну операцію').max(2000),
});

export const ruleSchema = z.object({
  pattern: z.string().trim().min(2, 'Щонайменше 2 символи').max(100),
  categoryId: z.number().int().positive(),
});

export function createImportService(db: Db, deps: {
  accounts: AccountsService;
  categories: CategoriesService;
  transactions: TransactionsService;
  statements: StatementSource;
}) {
  const categorizer = buildCategorizer();

  async function context(userId: number): Promise<CategorizeContext> {
    const [cats, rules] = await Promise.all([
      db.select({ id: categories.id, name: categories.name, type: categories.type })
        .from(categories).where(eq(categories.userId, userId)),
      db.select({ pattern: categoryRules.pattern, categoryId: categoryRules.categoryId })
        .from(categoryRules).where(eq(categoryRules.userId, userId)),
    ]);
    return { categories: cats, rules };
  }

  async function preview(userId: number, accountId: number, rows: StatementRow[]): Promise<{ rows: PreviewRow[]; currency: string }> {
    const account = await deps.accounts.getOwned(userId, accountId);
    const foreign = rows.find((r) => r.currency !== account.currency);
    if (foreign) {
      throw badRequest(`У виписці операції в ${foreign.currency}, а рахунок «${account.name}» — у ${account.currency}. Оберіть рахунок у тій самій валюті.`);
    }
    const ctx = await context(userId);
    const existing = await deps.transactions.existingExternalIds(userId, rows.map((r) => r.externalId));
    return {
      currency: account.currency,
      rows: rows
        .map((r) => {
          const type = r.amount < 0 ? 'expense' as const : 'income' as const;
          const match = categorizer.handle({ description: r.description, type, mcc: r.mcc, bankCategory: r.bankCategory }, ctx);
          return {
            externalId: r.externalId,
            occurredOn: r.occurredOn,
            type,
            amount: fromMinor(Math.abs(r.amount)),
            description: r.description,
            categoryId: match?.categoryId ?? null,
            reason: match?.reason ?? null,
            duplicate: existing.has(r.externalId),
          };
        })
        .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn)),
    };
  }

  return {
    async monobankAccounts(token: string) {
      return deps.statements.monobankAccounts(token);
    },

    async previewMonobank(userId: number, input: z.output<typeof monobankPreviewSchema>) {
      const account = await deps.accounts.getOwned(userId, input.accountId);
      const rows = await deps.statements.monobankStatement({
        token: input.token, accountId: input.monoAccountId, from: input.from, to: input.to, currency: account.currency,
      });
      return preview(userId, input.accountId, rows);
    },

    async previewCsv(userId: number, input: z.output<typeof csvPreviewSchema>) {
      const account = await deps.accounts.getOwned(userId, input.accountId);
      return preview(userId, input.accountId, await deps.statements.parseCsv(input.content, account.currency));
    },

    async commit(userId: number, input: z.output<typeof commitSchema>) {
      await deps.accounts.getOwned(userId, input.accountId);
      const ctx = await context(userId);
      for (const r of input.rows) {
        if (r.categoryId && !ctx.categories.some((c) => c.id === r.categoryId && c.type === r.type)) {
          throw badRequest(`Категорія не підходить для операції «${r.description}»`);
        }
      }
      return deps.transactions.createMany(userId, input.rows.map((r) => ({
        accountId: input.accountId,
        type: r.type,
        amount: r.amount,
        occurredOn: r.occurredOn,
        categoryId: r.categoryId,
        description: r.description || null,
        source: input.source,
        externalId: r.externalId,
      })));
    },

    async listRules(userId: number) {
      return db.select({
        id: categoryRules.id,
        pattern: categoryRules.pattern,
        categoryId: categoryRules.categoryId,
        categoryName: categories.name,
        categoryColor: categories.color,
        categoryType: categories.type,
      }).from(categoryRules)
        .innerJoin(categories, eq(categories.id, categoryRules.categoryId))
        .where(eq(categoryRules.userId, userId))
        .orderBy(asc(categoryRules.pattern));
    },

    async createRule(userId: number, input: z.output<typeof ruleSchema>) {
      await deps.categories.findOwned(userId, input.categoryId);
      const [row] = await db.insert(categoryRules).values({ userId, ...input }).returning();
      return row;
    },

    async removeRule(userId: number, id: number) {
      const deleted = await db.delete(categoryRules)
        .where(and(eq(categoryRules.id, id), eq(categoryRules.userId, userId)))
        .returning({ id: categoryRules.id });
      if (!deleted.length) throw notFound('Правило');
    },

    /** Для тестів і підказок: категоризація одного опису. */
    async suggest(userId: number, description: string, type: 'income' | 'expense') {
      return categorizer.handle({ description, type }, await context(userId));
    },
  };
}

export type ImportService = ReturnType<typeof createImportService>;
