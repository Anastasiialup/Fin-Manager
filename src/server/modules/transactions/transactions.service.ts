import {
  and, asc, desc, eq, gte, ilike, inArray, isNull, or, sql, type SQL,
} from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../../../database/drizzle';
import { categories, financialRecords, users } from '../../../../database/schema';
import { fromMinor, toMinor } from '../../../shared/money';
import { currencySchema, isoDateSchema, positiveMoneySchema, recordTypeSchema } from '../../../shared/validation';
import type { EventBus } from '../../events/event-bus';
import { badRequest, notFound } from '../../http/errors';
import type { AccountsService } from '../accounts/accounts.service';
import type { CategoriesService } from '../categories/categories.service';
import type { RatesService } from '../rates/rates.service';

export const createTransactionSchema = z.object({
  amount: positiveMoneySchema,
  accountId: z.number().int().positive({ message: 'Оберіть рахунок' }),
  // валюта визначається рахунком; якщо передана, має з ним збігатися
  currency: currencySchema.optional(),
  type: recordTypeSchema,
  occurredOn: isoDateSchema,
  categoryId: z.number().int().positive().nullable()
    .optional(),
  description: z.string().trim().max(500, 'Не більше 500 символів').nullable()
    .optional(),
  attachment: z.string().url().max(500).nullable()
    .optional(),
});

// Явний перелік полів, які можна змінювати: userId, amountBase, rate тощо клієнт не передає.
// У v1 PATCH робив .set(body) і дозволяв, наприклад, переписати запис на іншого користувача.
export const updateTransactionSchema = createTransactionSchema.partial();

export const SORT_FIELDS = ['occurredOn', 'amountBase', 'createdAt', 'category'] as const;

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100)
    .default(20),
  sort: z.enum(SORT_FIELDS).default('occurredOn'),
  order: z.enum(['asc', 'desc']).default('desc'),
  type: recordTypeSchema.optional(),
  categoryId: z.union([z.literal('none'), z.coerce.number().int().positive()]).optional(),
  accountId: z.coerce.number().int().positive().optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  q: z.string().trim().max(100).optional(),
});

export type CreateTransactionInput = z.output<typeof createTransactionSchema>;
export type UpdateTransactionInput = z.output<typeof updateTransactionSchema>;
export type ListQuery = z.output<typeof listQuerySchema>;

export type TransactionDto = {
  id: number;
  amount: string;
  currency: string;
  amountBase: string;
  rate: string;
  type: 'income' | 'expense';
  occurredOn: string;
  description: string | null;
  attachment: string | null;
  categoryId: number | null;
  categoryName: string | null;
  categoryColor: string | null;
  accountId: number;
  accountName: string | null;
  source: string;
  createdAt: string;
};

export type TransactionsPage = {
  items: TransactionDto[];
  total: number;
  page: number;
  pageSize: number;
  baseCurrency: string;
  totals: { income: string; expense: string };
};

const selection = {
  id: financialRecords.id,
  amount: financialRecords.amount,
  currency: financialRecords.currency,
  amountBase: financialRecords.amountBase,
  rate: financialRecords.rate,
  type: financialRecords.type,
  occurredOn: financialRecords.occurredOn,
  description: financialRecords.description,
  attachment: financialRecords.attachment,
  categoryId: financialRecords.categoryId,
  categoryName: categories.name,
  categoryColor: categories.color,
  accountId: financialRecords.accountId,
  accountName: sql<string | null>`(select a."name" from "Account" a where a."id" = ${financialRecords.accountId})`,
  source: financialRecords.source,
  createdAt: financialRecords.createdAt,
};

type Row = { [K in keyof typeof selection]: unknown } & { createdAt: Date };

const toDto = (r: Row): TransactionDto => ({ ...(r as unknown as TransactionDto), createdAt: r.createdAt.toISOString() });

export type InternalRecord = {
  accountId: number;
  type: 'income' | 'expense';
  amount: number; // мінорні одиниці, > 0
  occurredOn: string;
  categoryId: number | null;
  description: string | null;
  source: 'recurring' | 'monobank' | 'csv';
  externalId: string;
  recurringRuleId?: number;
};

export function createTransactionsService(db: Db, deps: {
  rates: RatesService; categories: CategoriesService; accounts: AccountsService; events: EventBus;
}) {
  async function baseCurrencyOf(userId: number): Promise<string> {
    const [u] = await db.select({ baseCurrency: users.baseCurrency }).from(users).where(eq(users.id, userId));
    if (!u) throw notFound('Користувача');
    return u.baseCurrency;
  }

  async function assertCategory(userId: number, categoryId: number | null | undefined, type: string) {
    if (!categoryId) return;
    const category = await deps.categories.findOwned(userId, categoryId);
    if (category.type !== type) {
      throw badRequest(
        type === 'income' ? 'Категорія призначена для витрат' : 'Категорія призначена для доходів',
      );
    }
  }

  function buildFilters(userId: number, q: Partial<ListQuery>): SQL {
    const conditions: (SQL | undefined)[] = [eq(financialRecords.userId, userId)];
    if (q.type) conditions.push(eq(financialRecords.type, q.type));
    if (q.accountId) conditions.push(eq(financialRecords.accountId, q.accountId));
    if (q.categoryId === 'none') conditions.push(isNull(financialRecords.categoryId));
    else if (q.categoryId) conditions.push(eq(financialRecords.categoryId, q.categoryId));
    if (q.from) conditions.push(gte(financialRecords.occurredOn, q.from));
    if (q.to) conditions.push(sql`${financialRecords.occurredOn} <= ${q.to}`);
    if (q.q) {
      const like = `%${q.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      conditions.push(or(ilike(financialRecords.description, like), ilike(categories.name, like)));
    }
    return and(...conditions)!;
  }

  async function getOwned(userId: number, id: number): Promise<TransactionDto> {
    const [row] = await db.select(selection).from(financialRecords)
      .leftJoin(categories, eq(categories.id, financialRecords.categoryId))
      .where(and(eq(financialRecords.id, id), eq(financialRecords.userId, userId)))
      .limit(1);
    if (!row) throw notFound('Операцію');
    return toDto(row);
  }

  return {
    getOwned,

    async list(userId: number, query: ListQuery): Promise<TransactionsPage> {
      const where = buildFilters(userId, query);
      const dir = query.order === 'asc' ? asc : desc;
      const sortColumn = {
        occurredOn: financialRecords.occurredOn,
        amountBase: financialRecords.amountBase,
        createdAt: financialRecords.createdAt,
        category: categories.name,
      }[query.sort];

      const [rows, [agg], baseCurrency] = await Promise.all([
        db.select(selection).from(financialRecords)
          .leftJoin(categories, eq(categories.id, financialRecords.categoryId))
          .where(where)
          .orderBy(dir(sortColumn), dir(financialRecords.id))
          .limit(query.pageSize)
          .offset((query.page - 1) * query.pageSize),
        db.select({
          total: sql<number>`count(*)::int`,
          income: sql<string>`coalesce(sum(${financialRecords.amountBase}) filter (where ${financialRecords.type} = 'income'), 0)`,
          expense: sql<string>`coalesce(sum(${financialRecords.amountBase}) filter (where ${financialRecords.type} = 'expense'), 0)`,
        }).from(financialRecords)
          .leftJoin(categories, eq(categories.id, financialRecords.categoryId))
          .where(where),
        baseCurrencyOf(userId),
      ]);

      return {
        items: rows.map(toDto),
        total: agg.total,
        page: query.page,
        pageSize: query.pageSize,
        baseCurrency,
        totals: { income: fromMinor(toMinor(String(agg.income))), expense: fromMinor(toMinor(String(agg.expense))) },
      };
    },

    async create(userId: number, input: CreateTransactionInput): Promise<TransactionDto> {
      const account = await deps.accounts.assertUsable(userId, input.accountId, input.type);
      if (input.currency && input.currency !== account.currency) {
        throw badRequest(`Валюта рахунку «${account.name}» — ${account.currency}`);
      }
      await assertCategory(userId, input.categoryId, input.type);
      const base = await baseCurrencyOf(userId);
      const converted = await deps.rates.convert(input.amount, account.currency, base);

      const [row] = await db.insert(financialRecords).values({
        userId,
        accountId: account.id,
        amount: fromMinor(input.amount),
        currency: account.currency,
        amountBase: fromMinor(converted.amount),
        rate: String(converted.rate),
        type: input.type,
        occurredOn: input.occurredOn,
        categoryId: input.categoryId ?? null,
        description: input.description || null,
        attachment: input.attachment ?? null,
        source: 'manual',
      }).returning({ id: financialRecords.id });

      await deps.events.emit('transaction.created', {
        userId,
        recordId: row.id,
        accountId: account.id,
        type: input.type,
        amount: input.amount,
        currency: account.currency,
        occurredOn: input.occurredOn,
        source: 'manual',
      });
      return getOwned(userId, row.id);
    },

    /**
     * Пакетне створення операцій з імпорту та регулярних платежів.
     * Повтор за externalId пропускається (ON CONFLICT DO NOTHING), тож операція ідемпотентна.
     */
    async createMany(userId: number, records: InternalRecord[]): Promise<{ created: number; skipped: number }> {
      if (!records.length) return { created: 0, skipped: 0 };
      const base = await baseCurrencyOf(userId);
      const accountCache = new Map<number, Awaited<ReturnType<AccountsService['getOwned']>>>();
      let created = 0;
      for (const r of records) {
        let account = accountCache.get(r.accountId);
        if (!account) {
          // eslint-disable-next-line no-await-in-loop
          account = await deps.accounts.getOwned(userId, r.accountId);
          accountCache.set(r.accountId, account);
        }
        // eslint-disable-next-line no-await-in-loop
        const converted = await deps.rates.convert(r.amount, account.currency, base);
        // eslint-disable-next-line no-await-in-loop
        const inserted = await db.insert(financialRecords).values({
          userId,
          accountId: account.id,
          amount: fromMinor(r.amount),
          currency: account.currency,
          amountBase: fromMinor(converted.amount),
          rate: String(converted.rate),
          type: r.type,
          occurredOn: r.occurredOn,
          categoryId: r.categoryId,
          description: r.description,
          source: r.source,
          externalId: r.externalId,
          recurringRuleId: r.recurringRuleId ?? null,
        }).onConflictDoNothing().returning({ id: financialRecords.id });
        if (inserted.length) {
          created += 1;
          // eslint-disable-next-line no-await-in-loop
          await deps.events.emit('transaction.created', {
            userId,
            recordId: inserted[0].id,
            accountId: account.id,
            type: r.type,
            amount: r.amount,
            currency: account.currency,
            occurredOn: r.occurredOn,
            source: r.source,
          });
        }
      }
      return { created, skipped: records.length - created };
    },

    /** Які externalId уже є в БД (для позначки дублікатів у попередньому перегляді імпорту). */
    async existingExternalIds(userId: number, ids: string[]): Promise<Set<string>> {
      if (!ids.length) return new Set();
      const rows = await db.select({ id: financialRecords.externalId }).from(financialRecords)
        .where(and(eq(financialRecords.userId, userId), inArray(financialRecords.externalId, ids)));
      return new Set(rows.map((r) => r.id!));
    },

    async update(userId: number, id: number, input: UpdateTransactionInput): Promise<TransactionDto> {
      const current = await getOwned(userId, id);
      const type = input.type ?? current.type;
      const categoryId = input.categoryId === undefined ? current.categoryId : input.categoryId;
      await assertCategory(userId, categoryId, type);

      const patch: Partial<typeof financialRecords.$inferInsert> = {
        type,
        categoryId,
        occurredOn: input.occurredOn ?? current.occurredOn,
        description: input.description === undefined ? current.description : (input.description || null),
        attachment: input.attachment === undefined ? current.attachment : input.attachment,
      };

      const accountId = input.accountId ?? current.accountId;
      const account = await deps.accounts.assertUsable(userId, accountId, type);
      if (input.currency && input.currency !== account.currency) {
        throw badRequest(`Валюта рахунку «${account.name}» — ${account.currency}`);
      }
      const amountChanged = input.amount !== undefined && input.amount !== toMinor(current.amount);
      const currencyChanged = account.currency !== current.currency;
      patch.accountId = account.id;
      if (amountChanged || currencyChanged) {
        const amount = input.amount ?? toMinor(current.amount);
        const converted = await deps.rates.convert(amount, account.currency, await baseCurrencyOf(userId));
        Object.assign(patch, {
          amount: fromMinor(amount),
          currency: account.currency,
          amountBase: fromMinor(converted.amount),
          rate: String(converted.rate),
        });
      }

      await db.update(financialRecords).set(patch)
        .where(and(eq(financialRecords.id, id), eq(financialRecords.userId, userId)));
      return getOwned(userId, id);
    },

    async remove(userId: number, id: number): Promise<void> {
      const deleted = await db.delete(financialRecords)
        .where(and(eq(financialRecords.id, id), eq(financialRecords.userId, userId)))
        .returning({ id: financialRecords.id });
      if (!deleted.length) throw notFound('Операцію');
    },

    /** Вивантаження у CSV (роздільник «;» і BOM — щоб Excel з українською локаллю відкривав коректно). */
    async exportCsv(userId: number, query: Partial<ListQuery>): Promise<string> {
      const where = buildFilters(userId, query);
      const [rows, base] = await Promise.all([
        db.select(selection).from(financialRecords)
          .leftJoin(categories, eq(categories.id, financialRecords.categoryId))
          .where(where)
          .orderBy(desc(financialRecords.occurredOn), desc(financialRecords.id))
          .limit(50_000),
        baseCurrencyOf(userId),
      ]);
      const esc = (v: unknown) => {
        const s = v === null || v === undefined ? '' : String(v);
        return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const header = ['Дата', 'Тип', 'Рахунок', 'Категорія', 'Опис', 'Сума', 'Валюта', `Сума, ${base}`, 'Курс'];
      const lines = rows.map((r) => [
        r.occurredOn,
        r.type === 'income' ? 'Дохід' : 'Витрата',
        r.accountName ?? '',
        r.categoryName ?? '',
        r.description ?? '',
        String(r.amount).replace('.', ','),
        r.currency,
        String(r.amountBase).replace('.', ','),
        String(r.rate).replace('.', ','),
      ].map(esc).join(';'));
      return `\uFEFF${[header.join(';'), ...lines].join('\r\n')}\r\n`;
    },

    /** Перерахунок усіх сум після зміни базової валюти користувача. */
    async rebase(userId: number, newBase: string): Promise<void> {
      const currencies = await db.selectDistinct({ currency: financialRecords.currency })
        .from(financialRecords).where(eq(financialRecords.userId, userId));
      for (const { currency } of currencies) {
        // eslint-disable-next-line no-await-in-loop
        const rate = await deps.rates.getRate(currency, newBase);
        // eslint-disable-next-line no-await-in-loop
        await db.update(financialRecords)
          .set({
            amountBase: sql`round(${financialRecords.amount} * ${String(rate)}::numeric, 2)`,
            rate: String(rate),
          })
          .where(and(eq(financialRecords.userId, userId), eq(financialRecords.currency, currency)));
      }
    },
  };
}

export type TransactionsService = ReturnType<typeof createTransactionsService>;

