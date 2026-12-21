import { and, asc, eq, gte, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../../../database/drizzle';
import { budgets, categories, financialRecords } from '../../../../database/schema';
import { addMonths, monthStart, type ISODate } from '../../../shared/dates';
import { fromMinor, toMinor } from '../../../shared/money';
import { positiveMoneySchema } from '../../../shared/validation';
import { badRequest, conflict, notFound } from '../../http/errors';
import { budgetStatus, type BudgetStatus } from '../analytics/analytics.calc';
import type { CategoriesService } from '../categories/categories.service';

export const createBudgetSchema = z.object({
  categoryId: z.number().int().positive(),
  monthlyLimit: positiveMoneySchema,
});

export const updateBudgetSchema = z.object({ monthlyLimit: positiveMoneySchema });

export type BudgetRow = {
  id: number;
  categoryId: number;
  categoryName: string;
  categoryColor: string;
  limit: number; // minor
  spent: number; // minor, поточний місяць
};

export type BudgetView = BudgetRow & {
  pct: number;
  projected: number;
  remaining: number;
  status: BudgetStatus;
};

export function createBudgetsService(db: Db, deps: { categories: CategoriesService }) {
  return {
    /** Бюджети поточного місяця зі статусом (ок / ризик перевищення / перевищено). */
    async overview(userId: number, today: ISODate): Promise<BudgetView[]> {
      const rows = await this.listWithSpending(userId, today);
      return rows.map((r) => ({ ...r, ...budgetStatus(r.limit, r.spent, today) }));
    },

    /** Бюджети з фактичними витратами за місяць, що містить дату `month`. */
    async listWithSpending(userId: number, month: ISODate): Promise<BudgetRow[]> {
      const from = monthStart(month);
      const to = addMonths(from, 1);
      const spent = db.select({
        categoryId: financialRecords.categoryId,
        total: sql<string>`sum(${financialRecords.amountBase})`.as('total'),
      }).from(financialRecords)
        .where(and(
          eq(financialRecords.userId, userId),
          eq(financialRecords.type, 'expense'),
          gte(financialRecords.occurredOn, from),
          lt(financialRecords.occurredOn, to),
        ))
        .groupBy(financialRecords.categoryId)
        .as('spent');

      const rows = await db.select({
        id: budgets.id,
        categoryId: budgets.categoryId,
        categoryName: categories.name,
        categoryColor: categories.color,
        limit: budgets.monthlyLimit,
        spent: sql<string>`coalesce(${spent.total}, 0)`,
      }).from(budgets)
        .innerJoin(categories, eq(categories.id, budgets.categoryId))
        .leftJoin(spent, eq(spent.categoryId, budgets.categoryId))
        .where(eq(budgets.userId, userId))
        .orderBy(asc(categories.name));

      return rows.map((r) => ({
        ...r,
        limit: toMinor(String(r.limit)),
        spent: toMinor(String(r.spent)),
      }));
    },

    async create(userId: number, input: z.output<typeof createBudgetSchema>) {
      const category = await deps.categories.findOwned(userId, input.categoryId);
      if (category.type !== 'expense') throw badRequest('Бюджет можна встановити лише для категорії витрат');
      const [existing] = await db.select({ id: budgets.id }).from(budgets)
        .where(and(eq(budgets.userId, userId), eq(budgets.categoryId, input.categoryId)));
      if (existing) throw conflict(`Для категорії «${category.name}» бюджет уже встановлено`);
      const [row] = await db.insert(budgets).values({
        userId, categoryId: input.categoryId, monthlyLimit: fromMinor(input.monthlyLimit),
      }).returning();
      return row;
    },

    async update(userId: number, id: number, input: z.output<typeof updateBudgetSchema>) {
      const [row] = await db.update(budgets).set({ monthlyLimit: fromMinor(input.monthlyLimit) })
        .where(and(eq(budgets.id, id), eq(budgets.userId, userId))).returning();
      if (!row) throw notFound('Бюджет');
      return row;
    },

    async remove(userId: number, id: number) {
      const deleted = await db.delete(budgets).where(and(eq(budgets.id, id), eq(budgets.userId, userId)))
        .returning({ id: budgets.id });
      if (!deleted.length) throw notFound('Бюджет');
    },
  };
}

export type BudgetsService = ReturnType<typeof createBudgetsService>;
