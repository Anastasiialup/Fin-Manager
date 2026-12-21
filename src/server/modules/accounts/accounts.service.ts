import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../../../database/drizzle';
import { accounts, financialRecords, transfers } from '../../../../database/schema';
import { todayISO } from '../../../shared/dates';
import { fromMinor, toMinor } from '../../../shared/money';
import { colorSchema, currencySchema, isoDateSchema, moneySchema, positiveMoneySchema } from '../../../shared/validation';
import type { DomainEvents } from '../../events/event-bus';
import { AppError, badRequest, conflict, notFound } from '../../http/errors';
import type { RatesService } from '../rates/rates.service';
import { isLockedNow, roundUpDiff } from './accounts.calc';

export const ACCOUNT_TYPES = ['card', 'cash', 'deposit', 'jar'] as const;

export const createAccountSchema = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(80),
  type: z.enum(ACCOUNT_TYPES),
  currency: currencySchema,
  color: colorSchema.optional(),
  openingBalance: moneySchema.optional(),
  targetAmount: positiveMoneySchema.nullable().optional(),
  roundUpStep: z.union([z.literal(10), z.literal(50), z.literal(100)]).nullable().optional(),
  roundUpSourceId: z.number().int().positive().nullable()
    .optional(),
});

export const updateAccountSchema = createAccountSchema.omit({ type: true }).partial().extend({
  archived: z.boolean().optional(),
});

export const lockSchema = z.object({
  locked: z.boolean(),
  lockedUntil: isoDateSchema.nullable().optional(),
  // дострокове розблокування «недоторканих коштів» потребує явного підтвердження
  confirmEarlyUnlock: z.boolean().optional(),
});

export const transferSchema = z.object({
  fromAccountId: z.number().int().positive(),
  toAccountId: z.number().int().positive(),
  amount: positiveMoneySchema,
  occurredOn: isoDateSchema.optional(),
  note: z.string().trim().max(255).nullable()
    .optional(),
});

export type AccountDto = {
  id: number;
  name: string;
  type: (typeof ACCOUNT_TYPES)[number];
  currency: string;
  color: string;
  openingBalance: string;
  archived: boolean;
  targetAmount: string | null;
  isLocked: boolean;
  lockedNow: boolean;
  lockedUntil: string | null;
  roundUpStep: number | null;
  roundUpSourceId: number | null;
  balance: string;
  progress: number | null;
  activity: number;
  createdAt: string;
};

export type TransferDto = {
  id: number;
  fromAccountId: number;
  fromName: string;
  toAccountId: number;
  toName: string;
  amount: string;
  amountTo: string;
  fromCurrency: string;
  toCurrency: string;
  kind: 'manual' | 'roundup' | 'goal';
  note: string | null;
  occurredOn: string;
};

// Баланс рахується в SQL: залишок на початок + доходи − витрати + перекази на рахунок − перекази з рахунку
const balanceSql = sql<string>`(
  "Account"."openingBalance"
  + coalesce((select sum(case when fr."type" = 'income' then fr."amount" else -fr."amount" end)
              from "FinancialRecord" fr where fr."accountId" = "Account"."id"), 0)
  + coalesce((select sum(t."amountTo") from "Transfer" t where t."toAccountId" = "Account"."id"), 0)
  - coalesce((select sum(t."amount") from "Transfer" t where t."fromAccountId" = "Account"."id"), 0)
)`;

const activitySql = sql<number>`(
  (select count(*) from "FinancialRecord" fr where fr."accountId" = "Account"."id")
  + (select count(*) from "Transfer" t where t."fromAccountId" = "Account"."id" or t."toAccountId" = "Account"."id")
)::int`;

export function createAccountsService(db: Db, deps: { rates: RatesService; today?: () => string }) {
  const today = deps.today ?? (() => todayISO());

  function toDto(row: typeof accounts.$inferSelect & { balance: string; activity: number }): AccountDto {
    const balance = toMinor(String(row.balance));
    const target = row.targetAmount ? toMinor(String(row.targetAmount)) : null;
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      currency: row.currency,
      color: row.color,
      openingBalance: String(row.openingBalance),
      archived: row.archived,
      targetAmount: row.targetAmount === null ? null : String(row.targetAmount),
      isLocked: row.isLocked,
      lockedNow: isLockedNow(row, today()),
      lockedUntil: row.lockedUntil,
      roundUpStep: row.roundUpStep,
      roundUpSourceId: row.roundUpSourceId,
      balance: fromMinor(balance),
      progress: target ? Math.min(1, Math.max(0, balance / target)) : null,
      activity: row.activity,
      createdAt: row.createdAt.toISOString(),
    };
  }

  const select = () => db.select({ ...getColumns(), balance: balanceSql, activity: activitySql }).from(accounts);

  function getColumns() {
    return {
      id: accounts.id,
      userId: accounts.userId,
      name: accounts.name,
      type: accounts.type,
      currency: accounts.currency,
      color: accounts.color,
      openingBalance: accounts.openingBalance,
      archived: accounts.archived,
      targetAmount: accounts.targetAmount,
      isLocked: accounts.isLocked,
      lockedUntil: accounts.lockedUntil,
      roundUpStep: accounts.roundUpStep,
      roundUpSourceId: accounts.roundUpSourceId,
      createdAt: accounts.createdAt,
    };
  }

  async function getOwned(userId: number, id: number): Promise<AccountDto> {
    const [row] = await select().where(and(eq(accounts.id, id), eq(accounts.userId, userId))).limit(1);
    if (!row) throw notFound('Рахунок');
    return toDto(row);
  }

  async function validateRoundUp(userId: number, jarCurrency: string, sourceId: number | null | undefined, selfId?: number) {
    if (!sourceId) return;
    if (sourceId === selfId) throw badRequest('Скарбничка не може заокруглювати сама себе');
    const source = await getOwned(userId, sourceId);
    if (source.type === 'jar') throw badRequest('Заокруглення можна брати лише з картки чи готівки');
    if (source.currency !== jarCurrency) throw badRequest('Валюта скарбнички має збігатися з валютою рахунку для заокруглення');
  }

  async function list(userId: number, opts: { includeArchived?: boolean } = {}): Promise<AccountDto[]> {
    const where = opts.includeArchived
      ? eq(accounts.userId, userId)
      : and(eq(accounts.userId, userId), eq(accounts.archived, false));
    const rows = await select().where(where).orderBy(asc(accounts.archived), asc(accounts.type), asc(accounts.id));
    return rows.map(toDto);
  }

  async function transfer(
    userId: number,
    input: z.output<typeof transferSchema>,
    meta: { kind?: 'manual' | 'roundup' | 'goal'; sourceRecordId?: number } = {},
  ): Promise<TransferDto> {
    if (input.fromAccountId === input.toAccountId) throw badRequest('Оберіть різні рахунки');
    const [from, to] = await Promise.all([getOwned(userId, input.fromAccountId), getOwned(userId, input.toAccountId)]);
    if (from.archived || to.archived) throw badRequest('Архівний рахунок не можна використовувати');
    if (from.lockedNow) {
      throw new AppError(423, 'JAR_LOCKED', from.lockedUntil
        ? `Скарбничка «${from.name}» заблокована до ${from.lockedUntil.split('-').reverse().join('.')}`
        : `Скарбничка «${from.name}» заблокована. Спершу розблокуйте її.`);
    }
    if (from.type === 'jar' && toMinor(from.balance) < input.amount) {
      throw badRequest(`У скарбничці «${from.name}» недостатньо коштів`);
    }
    const converted = await deps.rates.convert(input.amount, from.currency, to.currency);
    const [row] = await db.insert(transfers).values({
      userId,
      fromAccountId: from.id,
      toAccountId: to.id,
      amount: fromMinor(input.amount),
      amountTo: fromMinor(converted.amount),
      rate: String(converted.rate),
      kind: meta.kind ?? 'manual',
      note: input.note || null,
      occurredOn: input.occurredOn ?? today(),
      sourceRecordId: meta.sourceRecordId ?? null,
    }).returning({ id: transfers.id });
    const [dto] = await listTransfers(userId, { id: row.id });
    return dto;
  }

  async function listTransfers(userId: number, opts: { accountId?: number; id?: number; limit?: number } = {}): Promise<TransferDto[]> {
    const conditions = [eq(transfers.userId, userId)];
    if (opts.id) conditions.push(eq(transfers.id, opts.id));
    if (opts.accountId) conditions.push(or(eq(transfers.fromAccountId, opts.accountId), eq(transfers.toAccountId, opts.accountId))!);
    const rows = await db.select({
      id: transfers.id,
      fromAccountId: transfers.fromAccountId,
      toAccountId: transfers.toAccountId,
      amount: transfers.amount,
      amountTo: transfers.amountTo,
      kind: transfers.kind,
      note: transfers.note,
      occurredOn: transfers.occurredOn,
      fromName: sql<string>`(select "name" from "Account" a1 where a1."id" = ${transfers.fromAccountId})`,
      fromCurrency: sql<string>`(select "currency" from "Account" a2 where a2."id" = ${transfers.fromAccountId})`,
      toName: sql<string>`(select "name" from "Account" a3 where a3."id" = ${transfers.toAccountId})`,
      toCurrency: sql<string>`(select "currency" from "Account" a4 where a4."id" = ${transfers.toAccountId})`,
    }).from(transfers)
      .where(and(...conditions))
      .orderBy(desc(transfers.occurredOn), desc(transfers.id))
      .limit(opts.limit ?? 100);
    return rows.map((r) => ({ ...r, amount: String(r.amount), amountTo: String(r.amountTo) }));
  }

  return {
    getOwned,
    list,
    transfer,
    listTransfers,

    async create(userId: number, input: z.output<typeof createAccountSchema>): Promise<AccountDto> {
      const isJar = input.type === 'jar';
      if (isJar) await validateRoundUp(userId, input.currency, input.roundUpSourceId);
      const [row] = await db.insert(accounts).values({
        userId,
        name: input.name,
        type: input.type,
        currency: input.currency,
        color: input.color ?? (isJar ? '#b07a1e' : '#1d4734'),
        openingBalance: fromMinor(input.openingBalance ?? 0),
        targetAmount: isJar && input.targetAmount ? fromMinor(input.targetAmount) : null,
        roundUpStep: isJar && input.roundUpSourceId ? (input.roundUpStep ?? 10) : null,
        roundUpSourceId: isJar ? (input.roundUpSourceId ?? null) : null,
      }).returning({ id: accounts.id });
      return getOwned(userId, row.id);
    },

    async update(userId: number, id: number, input: z.output<typeof updateAccountSchema>): Promise<AccountDto> {
      const current = await getOwned(userId, id);
      if (input.currency && input.currency !== current.currency && current.activity > 0) {
        throw conflict('Валюту можна змінити лише для рахунку без операцій');
      }
      const isJar = current.type === 'jar';
      if (isJar && input.roundUpSourceId !== undefined) {
        await validateRoundUp(userId, input.currency ?? current.currency, input.roundUpSourceId, id);
      }
      const patch: Partial<typeof accounts.$inferInsert> = {};
      if (input.name !== undefined) patch.name = input.name;
      if (input.color !== undefined) patch.color = input.color;
      if (input.currency !== undefined) patch.currency = input.currency;
      if (input.openingBalance !== undefined) patch.openingBalance = fromMinor(input.openingBalance);
      if (input.archived !== undefined) patch.archived = input.archived;
      if (isJar && input.targetAmount !== undefined) patch.targetAmount = input.targetAmount ? fromMinor(input.targetAmount) : null;
      if (isJar && input.roundUpSourceId !== undefined) {
        patch.roundUpSourceId = input.roundUpSourceId;
        patch.roundUpStep = input.roundUpSourceId ? (input.roundUpStep ?? current.roundUpStep ?? 10) : null;
      } else if (isJar && input.roundUpStep !== undefined) {
        patch.roundUpStep = input.roundUpStep;
      }
      if (Object.keys(patch).length) {
        await db.update(accounts).set(patch).where(and(eq(accounts.id, id), eq(accounts.userId, userId)));
      }
      return getOwned(userId, id);
    },

    async setLock(userId: number, id: number, input: z.output<typeof lockSchema>): Promise<AccountDto> {
      const jar = await getOwned(userId, id);
      if (jar.type !== 'jar') throw badRequest('Блокувати можна лише скарбничку');
      if (input.locked) {
        if (input.lockedUntil && input.lockedUntil <= today()) throw badRequest('Дата розблокування має бути в майбутньому');
        await db.update(accounts).set({ isLocked: true, lockedUntil: input.lockedUntil ?? null }).where(eq(accounts.id, id));
      } else {
        if (jar.lockedNow && jar.lockedUntil && !input.confirmEarlyUnlock) {
          throw new AppError(423, 'EARLY_UNLOCK', 'Скарбничка заблокована до дати. Підтвердіть дострокове розблокування.');
        }
        await db.update(accounts).set({ isLocked: false, lockedUntil: null }).where(eq(accounts.id, id));
      }
      return getOwned(userId, id);
    },

    async remove(userId: number, id: number): Promise<void> {
      const acc = await getOwned(userId, id);
      if (acc.activity > 0) throw conflict('На рахунку є операції або перекази. Його можна лише архівувати.');
      await db.update(accounts).set({ roundUpSourceId: null, roundUpStep: null })
        .where(and(eq(accounts.userId, userId), eq(accounts.roundUpSourceId, id)));
      await db.delete(accounts).where(and(eq(accounts.id, id), eq(accounts.userId, userId)));
    },

    async removeTransfer(userId: number, id: number): Promise<void> {
      const [t] = await listTransfers(userId, { id });
      if (!t) throw notFound('Переказ');
      const to = await getOwned(userId, t.toAccountId);
      if (to.lockedNow) throw new AppError(423, 'JAR_LOCKED', `Скарбничка «${to.name}» заблокована — скасувати поповнення не можна`);
      await db.delete(transfers).where(and(eq(transfers.id, id), eq(transfers.userId, userId)));
    },

    /** Витрата з рахунку дозволена, лише якщо він не архівний і не заблокована скарбничка. */
    async assertUsable(userId: number, accountId: number, type: 'income' | 'expense'): Promise<AccountDto> {
      const acc = await getOwned(userId, accountId);
      if (acc.archived) throw badRequest('Рахунок в архіві');
      if (type === 'expense' && acc.lockedNow) {
        throw new AppError(423, 'JAR_LOCKED', `Скарбничка «${acc.name}» заблокована: витрачати з неї не можна`);
      }
      return acc;
    },

    async seedDefaults(userId: number, currency: string) {
      await db.insert(accounts).values([
        { userId, name: 'Картка', type: 'card', currency, color: '#1d4734' },
        { userId, name: 'Готівка', type: 'cash', currency, color: '#5a7f6c' },
      ]);
    },

    /** Підсумки в базовій валюті: усього, доступно (без заблокованих скарбничок), відкладено. */
    async totals(userId: number, base: string) {
      const all = await list(userId);
      let total = 0;
      let available = 0;
      let savings = 0;
      for (const a of all) {
        // eslint-disable-next-line no-await-in-loop
        const { amount } = await deps.rates.convert(toMinor(a.balance), a.currency, base).catch(() => ({ amount: 0 }));
        total += amount;
        if (!a.lockedNow) available += amount;
        if (a.type === 'jar' || a.type === 'deposit') savings += amount;
      }
      return {
        total, available, savings, accounts: all,
      };
    },

    /** Підписник події «операцію створено»: заокруглення витрати у скарбничку. */
    async handleRoundUp(event: DomainEvents['transaction.created']) {
      if (event.type !== 'expense') return;
      const jars = await db.select({ id: accounts.id, step: accounts.roundUpStep, createdAt: accounts.createdAt })
        .from(accounts)
        .where(and(
          eq(accounts.userId, event.userId),
          eq(accounts.roundUpSourceId, event.accountId),
          eq(accounts.archived, false),
        ));
      for (const jar of jars) {
        const diff = roundUpDiff(event.amount, jar.step ?? 10);
        // eslint-disable-next-line no-continue
        if (diff === 0 || event.occurredOn < jar.createdAt.toISOString().slice(0, 10)) continue;
        // eslint-disable-next-line no-await-in-loop
        await transfer(event.userId, {
          fromAccountId: event.accountId, toAccountId: jar.id, amount: diff, occurredOn: event.occurredOn, note: 'Заокруглення',
        }, { kind: 'roundup', sourceRecordId: event.recordId });
      }
    },

    /** Кількість операцій рахунку — для захисту від видалення. */
    async recordsCount(accountId: number) {
      const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(financialRecords)
        .where(eq(financialRecords.accountId, accountId));
      return n;
    },
  };
}

export type AccountsService = ReturnType<typeof createAccountsService>;
