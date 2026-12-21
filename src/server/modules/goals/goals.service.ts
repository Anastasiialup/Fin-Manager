import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../../../database/drizzle';
import { goalContributions, goals } from '../../../../database/schema';
import { fromMinor, toMinor } from '../../../shared/money';
import { currencySchema, isoDateSchema, moneySchema, positiveMoneySchema } from '../../../shared/validation';
import { badRequest, notFound } from '../../http/errors';

export const createGoalSchema = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(120),
  description: z.string().trim().max(1000).nullable()
    .optional(),
  price: positiveMoneySchema,
  currency: currencySchema,
  targetDate: isoDateSchema.nullable().optional(),
  photo: z.string().url().max(500).nullable()
    .optional(),
});

export const updateGoalSchema = createGoalSchema.partial().extend({
  status: z.enum(['not_completed', 'achieved']).optional(),
});

export const contributionSchema = z.object({
  amount: moneySchema.refine((m) => m !== 0, 'Сума не може бути нульовою'),
  note: z.string().trim().max(255).nullable()
    .optional(),
});

export type GoalDto = {
  id: number;
  name: string;
  description: string | null;
  price: string;
  currency: string;
  status: 'not_completed' | 'achieved';
  photo: string | null;
  targetDate: string | null;
  achievedAt: string | null;
  createdAt: string;
  saved: string;
  progress: number; // 0..1
};

export type ContributionDto = { id: number; amount: string; note: string | null; createdAt: string };

export function createGoalsService(db: Db) {
  // сума внесків по кожній цілі (агрегований підзапит + LEFT JOIN)
  const sums = db.select({
    goalId: goalContributions.goalId,
    total: sql<string>`sum(${goalContributions.amount})`.as('total'),
  }).from(goalContributions).groupBy(goalContributions.goalId).as('sums');

  const withSaved = () => db.select({ goal: goals, saved: sql<string>`coalesce(${sums.total}, 0)` })
    .from(goals)
    .leftJoin(sums, eq(sums.goalId, goals.id));

  async function getOwned(userId: number, id: number): Promise<GoalDto> {
    const [row] = await withSaved()
      .where(and(eq(goals.id, id), eq(goals.userId, userId))).limit(1);
    if (!row) throw notFound('Ціль');
    return toDto(row.goal, row.saved);
  }

  function toDto(g: typeof goals.$inferSelect, savedRaw: string): GoalDto {
    const saved = toMinor(String(savedRaw));
    const price = toMinor(String(g.price));
    return {
      id: g.id,
      name: g.name,
      description: g.description,
      price: String(g.price),
      currency: g.currency,
      status: g.status,
      photo: g.photo,
      targetDate: g.targetDate,
      achievedAt: g.achievedAt?.toISOString() ?? null,
      createdAt: g.createdAt.toISOString(),
      saved: fromMinor(saved),
      progress: price > 0 ? Math.min(1, Math.max(0, saved / price)) : 0,
    };
  }

  return {
    getOwned,

    async list(userId: number): Promise<GoalDto[]> {
      const rows = await withSaved()
        .where(eq(goals.userId, userId))
        .orderBy(asc(goals.status), asc(goals.targetDate), desc(goals.createdAt));
      return rows.map((r) => toDto(r.goal, r.saved));
    },

    async create(userId: number, input: z.output<typeof createGoalSchema>): Promise<GoalDto> {
      const [row] = await db.insert(goals).values({
        userId,
        name: input.name,
        description: input.description || null,
        price: fromMinor(input.price),
        currency: input.currency,
        targetDate: input.targetDate ?? null,
        photo: input.photo ?? null,
        status: 'not_completed',
      }).returning({ id: goals.id });
      return getOwned(userId, row.id);
    },

    async update(userId: number, id: number, input: z.output<typeof updateGoalSchema>): Promise<GoalDto> {
      const current = await getOwned(userId, id);
      const patch: Partial<typeof goals.$inferInsert> = {};
      if (input.name !== undefined) patch.name = input.name;
      if (input.description !== undefined) patch.description = input.description || null;
      if (input.price !== undefined) patch.price = fromMinor(input.price);
      if (input.currency !== undefined) patch.currency = input.currency;
      if (input.targetDate !== undefined) patch.targetDate = input.targetDate;
      if (input.photo !== undefined) patch.photo = input.photo;
      if (input.status !== undefined && input.status !== current.status) {
        patch.status = input.status;
        patch.achievedAt = input.status === 'achieved' ? new Date() : null;
      }
      if (Object.keys(patch).length) {
        await db.update(goals).set(patch).where(and(eq(goals.id, id), eq(goals.userId, userId)));
      }
      return getOwned(userId, id);
    },

    async remove(userId: number, id: number): Promise<void> {
      const deleted = await db.delete(goals).where(and(eq(goals.id, id), eq(goals.userId, userId)))
        .returning({ id: goals.id });
      if (!deleted.length) throw notFound('Ціль');
    },

    async listContributions(userId: number, goalId: number): Promise<ContributionDto[]> {
      await getOwned(userId, goalId);
      const rows = await db.select().from(goalContributions)
        .where(eq(goalContributions.goalId, goalId))
        .orderBy(desc(goalContributions.createdAt));
      return rows.map((r) => ({
        id: r.id, amount: String(r.amount), note: r.note, createdAt: r.createdAt.toISOString(),
      }));
    },

    /** Внесок (або зняття, якщо сума від'ємна). Ціль автоматично позначається досягнутою. */
    async contribute(userId: number, goalId: number, input: z.output<typeof contributionSchema>): Promise<GoalDto> {
      const goal = await getOwned(userId, goalId);
      const saved = toMinor(goal.saved);
      if (saved + input.amount < 0) {
        throw badRequest('Не можна зняти більше, ніж накопичено');
      }
      await db.insert(goalContributions).values({
        goalId, amount: fromMinor(input.amount), note: input.note || null,
      });

      const reached = saved + input.amount >= toMinor(goal.price);
      if (reached !== (goal.status === 'achieved')) {
        await db.update(goals).set({
          status: reached ? 'achieved' : 'not_completed',
          achievedAt: reached ? new Date() : null,
        }).where(eq(goals.id, goalId));
      }
      return getOwned(userId, goalId);
    },
  };
}

export type GoalsService = ReturnType<typeof createGoalsService>;
