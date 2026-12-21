import { and, asc, eq, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../../../database/drizzle';
import { recurringRules } from '../../../../database/schema';
import { addMonths, monthKey, todayISO, type ISODate } from '../../../shared/dates';
import { fromMinor, toMinor, type Minor } from '../../../shared/money';
import { isoDateSchema, positiveMoneySchema, recordTypeSchema } from '../../../shared/validation';
import { badRequest, notFound } from '../../http/errors';
import type { AccountsService } from '../accounts/accounts.service';
import type { CategoriesService } from '../categories/categories.service';
import type { TransactionsService } from '../transactions/transactions.service';
import { nextAfter, occurrences, recurrenceStrategies, type Frequency } from './recurrence';

export const createRecurringSchema = z.object({
  accountId: z.number().int().positive(),
  categoryId: z.number().int().positive().nullable()
    .optional(),
  type: recordTypeSchema,
  amount: positiveMoneySchema,
  description: z.string().trim().min(1, 'Вкажіть назву').max(255),
  frequency: z.enum(['weekly', 'monthly', 'yearly']),
  interval: z.number().int().min(1).max(12)
    .default(1),
  startOn: isoDateSchema,
  endsOn: isoDateSchema.nullable().optional(),
});

export const updateRecurringSchema = createRecurringSchema.partial().extend({ active: z.boolean().optional() });

export type RecurringDto = {
  id: number;
  accountId: number;
  accountName: string | null;
  currency: string | null;
  categoryId: number | null;
  categoryName: string | null;
  categoryColor: string | null;
  type: 'income' | 'expense';
  amount: string;
  description: string;
  frequency: Frequency;
  frequencyLabel: string;
  interval: number;
  startOn: string;
  nextRunOn: string;
  endsOn: string | null;
  active: boolean;
  monthlyEquivalent: string; // для порівняння підписок між собою
};

const MONTHLY_FACTOR: Record<Frequency, number> = { weekly: 52 / 12, monthly: 1, yearly: 1 / 12 };

export function createRecurringService(db: Db, deps: {
  accounts: AccountsService; categories: CategoriesService; transactions: TransactionsService; today?: () => string;
}) {
  const today = deps.today ?? (() => todayISO());

  const select = () => db.select({
    rule: recurringRules,
    accountName: sql<string | null>`(select a."name" from "Account" a where a."id" = ${recurringRules.accountId})`,
    currency: sql<string | null>`(select a."currency" from "Account" a where a."id" = ${recurringRules.accountId})`,
    categoryName: sql<string | null>`(select c."name" from "Category" c where c."id" = ${recurringRules.categoryId})`,
    categoryColor: sql<string | null>`(select c."color" from "Category" c where c."id" = ${recurringRules.categoryId})`,
  }).from(recurringRules);

  type Row = Awaited<ReturnType<ReturnType<typeof select>['execute']>>[number];

  const toDto = ({ rule, ...rest }: Row): RecurringDto => ({
    ...rest,
    id: rule.id,
    accountId: rule.accountId,
    categoryId: rule.categoryId,
    type: rule.type,
    amount: String(rule.amount),
    description: rule.description,
    frequency: rule.frequency,
    frequencyLabel: rule.interval === 1
      ? recurrenceStrategies[rule.frequency].label
      : `кожні ${rule.interval} ${{ weekly: 'тиж.', monthly: 'міс.', yearly: 'р.' }[rule.frequency]}`,
    interval: rule.interval,
    startOn: rule.startOn,
    nextRunOn: rule.nextRunOn,
    endsOn: rule.endsOn,
    active: rule.active,
    monthlyEquivalent: fromMinor(Math.round((toMinor(String(rule.amount)) * MONTHLY_FACTOR[rule.frequency]) / rule.interval)),
  });

  async function getOwned(userId: number, id: number) {
    const [row] = await select().where(and(eq(recurringRules.id, id), eq(recurringRules.userId, userId))).limit(1);
    if (!row) throw notFound('Регулярний платіж');
    return toDto(row);
  }

  async function validate(userId: number, input: { accountId: number; categoryId?: number | null; type: 'income' | 'expense' }) {
    await deps.accounts.assertUsable(userId, input.accountId, input.type);
    if (input.categoryId) {
      const c = await deps.categories.findOwned(userId, input.categoryId);
      if (c.type !== input.type) throw badRequest('Тип категорії не відповідає типу платежу');
    }
  }

  return {
    getOwned,

    async list(userId: number): Promise<RecurringDto[]> {
      const rows = await select().where(eq(recurringRules.userId, userId))
        .orderBy(asc(recurringRules.active), asc(recurringRules.nextRunOn));
      return rows.map(toDto).sort((a, b) => Number(b.active) - Number(a.active));
    },

    async create(userId: number, input: z.output<typeof createRecurringSchema>) {
      await validate(userId, input);
      if (input.endsOn && input.endsOn < input.startOn) throw badRequest('Дата завершення раніша за дату початку');
      const [row] = await db.insert(recurringRules).values({
        userId,
        accountId: input.accountId,
        categoryId: input.categoryId ?? null,
        type: input.type,
        amount: fromMinor(input.amount),
        description: input.description,
        frequency: input.frequency,
        interval: input.interval,
        startOn: input.startOn,
        nextRunOn: input.startOn,
        endsOn: input.endsOn ?? null,
      }).returning({ id: recurringRules.id });
      await this.materializeDue(userId);
      return getOwned(userId, row.id);
    },

    async update(userId: number, id: number, input: z.output<typeof updateRecurringSchema>) {
      const current = await getOwned(userId, id);
      const merged = {
        accountId: input.accountId ?? current.accountId,
        categoryId: input.categoryId === undefined ? current.categoryId : input.categoryId,
        type: input.type ?? current.type,
      };
      await validate(userId, merged);
      const patch: Partial<typeof recurringRules.$inferInsert> = { ...merged };
      if (input.amount !== undefined) patch.amount = fromMinor(input.amount);
      if (input.description !== undefined) patch.description = input.description;
      if (input.frequency !== undefined) patch.frequency = input.frequency;
      if (input.interval !== undefined) patch.interval = input.interval;
      if (input.endsOn !== undefined) patch.endsOn = input.endsOn;
      if (input.active !== undefined) patch.active = input.active;
      if (input.startOn !== undefined && input.startOn !== current.startOn) {
        patch.startOn = input.startOn;
        patch.nextRunOn = input.startOn > today() ? input.startOn : current.nextRunOn;
      }
      await db.update(recurringRules).set(patch).where(and(eq(recurringRules.id, id), eq(recurringRules.userId, userId)));
      return getOwned(userId, id);
    },

    async remove(userId: number, id: number) {
      await getOwned(userId, id);
      // створені раніше операції лишаються в історії (recurringRuleId -> NULL)
      await db.delete(recurringRules).where(and(eq(recurringRules.id, id), eq(recurringRules.userId, userId)));
    },

    /**
     * Створює операції для всіх платежів, дата яких настала. Ідемпотентно:
     * externalId «rec:<id>:<дата>» не дасть створити ту саму операцію двічі,
     * навіть якщо дві вкладки браузера відкриються одночасно.
     */
    async materializeDue(userId?: number, until: ISODate = today()): Promise<number> {
      const where = userId
        ? and(eq(recurringRules.userId, userId), eq(recurringRules.active, true), lte(recurringRules.nextRunOn, until))
        : and(eq(recurringRules.active, true), lte(recurringRules.nextRunOn, until));
      const due = await db.select().from(recurringRules).where(where);
      let created = 0;
      for (const rule of due) {
        const dates = occurrences(rule, until);
        if (dates.length) {
          // eslint-disable-next-line no-await-in-loop
          const res = await deps.transactions.createMany(rule.userId, dates.map((date) => ({
            accountId: rule.accountId,
            type: rule.type,
            amount: toMinor(String(rule.amount)),
            occurredOn: date,
            categoryId: rule.categoryId,
            description: rule.description,
            source: 'recurring' as const,
            externalId: `rec:${rule.id}:${date}`,
            recurringRuleId: rule.id,
          })));
          created += res.created;
        }
        const next = dates.length ? nextAfter(rule, dates[dates.length - 1]) : rule.nextRunOn;
        const finished = Boolean(rule.endsOn && next > rule.endsOn);
        // eslint-disable-next-line no-await-in-loop
        await db.update(recurringRules).set({ nextRunOn: next, active: !finished }).where(eq(recurringRules.id, rule.id));
      }
      return created;
    },

    /** Назви активних регулярних платежів: такі операції в історії не входять у базовий рівень прогнозу. */
    async activeDescriptions(userId: number): Promise<string[]> {
      const rows = await db.select({ d: recurringRules.description }).from(recurringRules)
        .where(and(eq(recurringRules.userId, userId), eq(recurringRules.active, true)));
      return [...new Set(rows.map((r) => r.d))];
    },

    /** Очікувані регулярні доходи й витрати по місяцях (у базовій валюті) — для прогнозу cash flow. */
    async projectedByMonth(
      userId: number,
      fromMonthStart: ISODate,
      months: number,
      convert: (amount: Minor, currency: string) => Promise<Minor>,
    ): Promise<Map<string, { income: Minor; expense: Minor }>> {
      const rules = await select().where(and(eq(recurringRules.userId, userId), eq(recurringRules.active, true)));
      const until = addMonths(fromMonthStart, months);
      const out = new Map<string, { income: Minor; expense: Minor }>();
      for (const { rule, currency } of rules) {
        const dates = occurrences(rule, until, 400).filter((d) => d >= fromMonthStart && d < until);
        // eslint-disable-next-line no-await-in-loop
        const amount = await convert(toMinor(String(rule.amount)), currency ?? 'UAH');
        for (const d of dates) {
          const key = monthKey(d);
          const slot = out.get(key) ?? { income: 0, expense: 0 };
          slot[rule.type] += amount;
          out.set(key, slot);
        }
      }
      return out;
    },
  };
}

export type RecurringService = ReturnType<typeof createRecurringService>;
