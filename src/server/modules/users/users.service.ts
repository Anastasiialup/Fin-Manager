import { compare, hash } from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../../../database/drizzle';
import { accounts, financialRecords, goals, users } from '../../../../database/schema';
import { currencySchema, passwordSchema, usernameSchema } from '../../../shared/validation';
import { AppError, badRequest, conflict, notFound } from '../../http/errors';
import type { AccountsService } from '../accounts/accounts.service';
import type { CategoriesService } from '../categories/categories.service';
import type { TransactionsService } from '../transactions/transactions.service';

export const registerSchema = z.object({
  username: usernameSchema,
  email: z.string().trim().toLowerCase().email('Некоректний email'),
  password: passwordSchema,
});

export const updateProfileSchema = z.object({
  username: usernameSchema.optional(),
  profileImage: z.string().url().max(500).nullable()
    .optional(),
  baseCurrency: currencySchema.optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: passwordSchema,
});

export type ProfileDto = {
  id: number;
  username: string;
  email: string;
  profileImage: string | null;
  baseCurrency: string;
  createdAt: string;
  /** Дата першої активності: для акаунтів з v1 createdAt з'явився лише під час міграції, тож беремо ранішу з дат. */
  memberSince: string;
  stats: { records: number; accounts: number; goals: number };
  hasPassword: boolean;
};

const BCRYPT_ROUNDS = 12;

export function createUsersService(
  db: Db,
  deps: { categories: CategoriesService; accounts: AccountsService; transactions?: TransactionsService },
) {
  async function findByEmail(email: string) {
    const [u] = await db.select().from(users).where(sql`lower(${users.email}) = lower(${email})`).limit(1);
    return u ?? null;
  }

  async function uniqueUsername(wanted: string): Promise<string> {
    const base = wanted.trim().slice(0, 40) || 'user';
    for (let i = 0; i < 20; i += 1) {
      const candidate = i === 0 ? base : `${base}${Math.floor(Math.random() * 9000 + 1000)}`;
      // eslint-disable-next-line no-await-in-loop
      const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.username, candidate)).limit(1);
      if (!taken) return candidate;
    }
    throw new AppError(500, 'USERNAME_GENERATION', 'Не вдалося підібрати імʼя користувача');
  }

  return {
    findByEmail,

    async getProfile(userId: number): Promise<ProfileDto> {
      const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!u) throw notFound('Користувача');
      const [st] = await db.select({
        first: sql<string | null>`(select min(${financialRecords.occurredOn})::text from ${financialRecords} where ${financialRecords.userId} = ${userId})`,
        records: sql<number>`(select count(*)::int from ${financialRecords} where ${financialRecords.userId} = ${userId})`,
        accounts: sql<number>`(select count(*)::int from ${accounts} where ${accounts.userId} = ${userId} and not ${accounts.archived})`,
        goals: sql<number>`(select count(*)::int from ${goals} where ${goals.userId} = ${userId})`,
      }).from(sql`(select 1) as one`);
      const created = u.createdAt.toISOString().slice(0, 10);
      // пароль (навіть хеш) ніколи не залишає сервер — у v1 /api/profile/[id] віддавав його будь-кому
      return {
        id: u.id,
        username: u.username,
        email: u.email,
        profileImage: u.profileImage,
        baseCurrency: u.baseCurrency,
        createdAt: u.createdAt.toISOString(),
        memberSince: st.first && st.first < created ? st.first : created,
        stats: { records: Number(st.records), accounts: Number(st.accounts), goals: Number(st.goals) },
        hasPassword: Boolean(u.password),
      };
    },

    async register(input: z.output<typeof registerSchema>) {
      if (await findByEmail(input.email)) throw conflict('Користувач з таким email уже зареєстрований');
      const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.username, input.username));
      if (taken) throw conflict('Це імʼя користувача вже зайняте');

      const [u] = await db.insert(users).values({
        username: input.username,
        email: input.email,
        password: await hash(input.password, BCRYPT_ROUNDS),
      }).returning({ id: users.id });
      await deps.categories.seedDefaults(u.id);
      await deps.accounts.seedDefaults(u.id, 'UAH');
      return u.id;
    },

    /** Перевірка логіна й пароля. Повертає null і для невідомого email, і для хибного пароля. */
    async verifyCredentials(email: string, password: string) {
      const u = await findByEmail(email);
      if (!u?.password) return null;
      const ok = await compare(password, u.password);
      return ok ? { id: String(u.id), email: u.email, username: u.username } : null;
    },

    /** Створює користувача для входу через Google/GitHub (якщо його ще немає). */
    async ensureOAuthUser(profile: { email: string; name?: string | null; image?: string | null }) {
      const existing = await findByEmail(profile.email);
      if (existing) return existing;
      const username = await uniqueUsername(profile.name || profile.email.split('@')[0]);
      const [created] = await db.insert(users).values({
        username,
        email: profile.email.toLowerCase(),
        password: null,
        profileImage: profile.image ?? null,
      }).returning();
      await deps.categories.seedDefaults(created.id);
      await deps.accounts.seedDefaults(created.id, 'UAH');
      return created;
    },

    async updateProfile(userId: number, input: z.output<typeof updateProfileSchema>) {
      const current = await this.getProfile(userId);
      if (input.username && input.username !== current.username) {
        const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.username, input.username));
        if (taken) throw conflict('Це імʼя користувача вже зайняте');
      }
      if (input.baseCurrency && input.baseCurrency !== current.baseCurrency) {
        if (!deps.transactions) throw new Error('transactions service is required to change base currency');
        await deps.transactions.rebase(userId, input.baseCurrency);
      }
      await db.update(users).set({
        ...(input.username !== undefined && { username: input.username }),
        ...(input.profileImage !== undefined && { profileImage: input.profileImage }),
        ...(input.baseCurrency !== undefined && { baseCurrency: input.baseCurrency }),
      }).where(eq(users.id, userId));
      return this.getProfile(userId);
    },

    async changePassword(userId: number, input: z.output<typeof changePasswordSchema>) {
      const [u] = await db.select().from(users).where(eq(users.id, userId));
      if (!u) throw notFound('Користувача');
      if (u.password) {
        if (!input.currentPassword || !(await compare(input.currentPassword, u.password))) {
          throw badRequest('Поточний пароль введено неправильно');
        }
      }
      await db.update(users).set({ password: await hash(input.newPassword, BCRYPT_ROUNDS) })
        .where(eq(users.id, userId));
    },

    async deleteAccount(userId: number) {
      // каскадні FK видаляють категорії, операції, цілі та бюджети користувача
      await db.delete(users).where(eq(users.id, userId));
    },
  };
}

export type UsersService = ReturnType<typeof createUsersService>;
