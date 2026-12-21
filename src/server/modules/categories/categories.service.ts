import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../../../database/drizzle';
import { categories, financialRecords } from '../../../../database/schema';
import { colorSchema, recordTypeSchema } from '../../../shared/validation';
import { conflict, notFound } from '../../http/errors';

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(60, 'Не більше 60 символів'),
  type: recordTypeSchema,
  color: colorSchema,
  isSavings: z.boolean().optional().default(false),
});

export const updateCategorySchema = createCategorySchema.partial();

export type CreateCategoryInput = z.output<typeof createCategorySchema>;
export type UpdateCategoryInput = z.output<typeof updateCategorySchema>;

export type CategoryDto = {
  id: number;
  name: string;
  type: 'income' | 'expense';
  color: string;
  isSavings: boolean;
  createdAt: string;
  recordsCount: number;
};

/** Набір категорій, який отримує кожен новий користувач. */
export const DEFAULT_CATEGORIES: CreateCategoryInput[] = [
  { name: 'Зарплата', type: 'income', color: '#2f7d5b', isSavings: false },
  { name: 'Інші доходи', type: 'income', color: '#5a9e7f', isSavings: false },
  { name: 'Продукти', type: 'expense', color: '#c2410c', isSavings: false },
  { name: 'Транспорт', type: 'expense', color: '#2563eb', isSavings: false },
  { name: 'Житло і комуналка', type: 'expense', color: '#7c3aed', isSavings: false },
  { name: 'Кафе і ресторани', type: 'expense', color: '#db2777', isSavings: false },
  { name: 'Здоров\'я', type: 'expense', color: '#0891b2', isSavings: false },
  { name: 'Розваги', type: 'expense', color: '#ca8a04', isSavings: false },
  { name: 'Заощадження', type: 'expense', color: '#4d7c0f', isSavings: true },
];

export function createCategoriesService(db: Db) {
  async function findOwned(userId: number, id: number) {
    const [row] = await db.select().from(categories)
      .where(and(eq(categories.id, id), eq(categories.userId, userId)))
      .limit(1);
    if (!row) throw notFound('Категорію');
    return row;
  }

  async function ensureUniqueName(userId: number, name: string, type: string, exceptId?: number) {
    const [dup] = await db.select({ id: categories.id }).from(categories)
      .where(and(
        eq(categories.userId, userId),
        eq(categories.type, type as 'income' | 'expense'),
        sql`lower(${categories.name}) = lower(${name})`,
      ))
      .limit(1);
    if (dup && dup.id !== exceptId) throw conflict(`Категорія «${name}» вже існує`);
  }

  return {
    findOwned,

    async list(userId: number): Promise<CategoryDto[]> {
      const rows = await db
        .select({
          id: categories.id,
          name: categories.name,
          type: categories.type,
          color: categories.color,
          isSavings: categories.isSavings,
          createdAt: categories.createdAt,
          recordsCount: sql<number>`count(${financialRecords.id})::int`,
        })
        .from(categories)
        .leftJoin(financialRecords, eq(financialRecords.categoryId, categories.id))
        .where(eq(categories.userId, userId))
        .groupBy(categories.id)
        .orderBy(asc(categories.type), asc(categories.name));

      return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
    },

    async create(userId: number, input: CreateCategoryInput) {
      await ensureUniqueName(userId, input.name, input.type);
      const [row] = await db.insert(categories).values({ ...input, userId }).returning();
      return row;
    },

    async update(userId: number, id: number, input: UpdateCategoryInput) {
      const current = await findOwned(userId, id);
      if (input.name || input.type) {
        await ensureUniqueName(userId, input.name ?? current.name, input.type ?? current.type, id);
      }
      if (input.type && input.type !== current.type) {
        const [{ count }] = await db.select({ count: sql<number>`count(*)::int` })
          .from(financialRecords).where(eq(financialRecords.categoryId, id));
        if (count > 0) throw conflict('Не можна змінити тип категорії, у якій уже є операції');
      }
      const [row] = await db.update(categories)
        .set(input)
        .where(and(eq(categories.id, id), eq(categories.userId, userId)))
        .returning();
      return row;
    },

    async remove(userId: number, id: number) {
      await findOwned(userId, id);
      // операції не зникають: ON DELETE SET NULL переводить їх у «Без категорії»
      await db.delete(categories).where(and(eq(categories.id, id), eq(categories.userId, userId)));
    },

    async seedDefaults(userId: number) {
      await db.insert(categories).values(DEFAULT_CATEGORIES.map((c) => ({ ...c, userId })));
    },
  };
}

export type CategoriesService = ReturnType<typeof createCategoriesService>;
