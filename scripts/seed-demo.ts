/* eslint-disable no-console, no-await-in-loop */
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { getDb } from '../database/drizzle';
import { migrate } from '../database/migrator';
import { users } from '../database/schema';
import { RatesService, type RatesProvider } from '../src/server/modules/rates/rates.service';
import { buildServices } from '../src/server/services';
import { addMonths, monthStart, todayISO } from '../src/shared/dates';
import { createExecutor } from './db-executor';

/*
 * Демо-дані для локального запуску й захисту: npm run db:seed
 * Створює користувача demo@fin.ua / demo12345 з історією за 12 місяців.
 * Курси фіксовані, тож скрипт не потребує інтернету.
 */

config({ path: '.env.local' });
config({ path: '.env' });

const FIXED: Record<string, Record<string, number>> = {
  UAH: { UAH: 1, USD: 0.0241, EUR: 0.0222 },
  USD: { USD: 1, UAH: 41.5, EUR: 0.92 },
  EUR: { EUR: 1, UAH: 45.1, USD: 1.087 },
};
const offline: RatesProvider = {
  fetchRates: async (base) => ({ base, rates: FIXED[base], updatedAt: new Date().toISOString() }),
};

// детермінований генератор, щоб демо-дані були однаковими при кожному запуску
let seed = 42;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const between = (min: number, max: number) => Math.round((min + rnd() * (max - min)) * 100);

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL не задано у .env');
  if (url.startsWith('pglite:')) {
    const { exec, close } = await createExecutor(url);
    await migrate(exec, { rates: new RatesService(offline), log: () => {} });
    await close();
  }

  const db = getDb();
  const s = buildServices(db, {
    rates: new RatesService(offline),
    storage: { upload: async () => { throw new Error('offline'); } },
  });

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, 'demo@fin.ua'));
  if (existing) await s.users.deleteAccount(existing.id);
  const userId = await s.users.register({ username: 'Анастасія', email: 'demo@fin.ua', password: 'demo12345' });

  const cats = Object.fromEntries((await s.categories.list(userId)).map((c) => [c.name, c.id]));
  const add = (type: 'income' | 'expense', amount: number, occurredOn: string, category: string | null, description: string | null, currency = 'UAH') => (
    s.transactions.create(userId, {
      amount, currency, type, occurredOn, categoryId: category ? cats[category] : null, description,
    })
  );

  const today = todayISO();
  const current = monthStart(today);
  for (let m = 11; m >= 0; m -= 1) {
    const start = addMonths(current, -m);
    const last = m === 0 ? Number(today.slice(8, 10)) : 28;
    const day = (d: number) => `${start.slice(0, 8)}${String(Math.min(d, last)).padStart(2, '0')}`;
    const inMonth = (d: number) => d <= last;

    if (inMonth(5)) await add('income', 3800000 + (m < 6 ? 400000 : 0), day(5), 'Зарплата', 'Зарплата');
    if (inMonth(20) && m % 3 === 0) await add('income', between(250, 400), day(20), 'Інші доходи', 'Фриланс: верстка лендингу', 'USD');
    if (inMonth(3)) await add('expense', between(7800, 8200), day(3), 'Житло і комуналка', 'Оренда та комуналка');
    if (inMonth(6)) await add('expense', 500000 + (m % 2) * 100000, day(6), 'Заощадження', 'Відкладено на депозит');
    for (const d of [2, 9, 16, 23]) {
      if (inMonth(d)) await add('expense', between(1100, 1900), day(d), 'Продукти', d === 2 ? 'Сільпо' : 'АТБ');
    }
    for (const d of [4, 12, 19, 26]) {
      if (inMonth(d)) await add('expense', between(120, 380), day(d), 'Транспорт', d % 2 ? 'Uklon' : 'Поповнення проїзного');
    }
    // у поточному місяці кафе помітно більше за звичне — щоб спрацювала аналітика аномалій
    const cafeVisits = m === 0 ? [1, 3, 7, 8, 10, 13, 14] : [7, 21];
    for (const d of cafeVisits) {
      if (inMonth(d)) await add('expense', between(350, 900), day(d), 'Кафе і ресторани', d % 2 ? 'Вечеря з друзями' : 'Кава й обід');
    }
    if (inMonth(15) && m % 2 === 1) await add('expense', between(600, 1500), day(15), 'Здоров\'я', 'Аптека');
    if (inMonth(18)) await add('expense', between(400, 1400), day(18), 'Розваги', m % 2 ? 'Кіно' : 'Концерт');
    if (inMonth(25) && m === 4) await add('expense', 120000, day(25), null, 'Подарунок мамі');
  }

  const cafe = cats['Кафе і ресторани'];
  await s.budgets.create(userId, { categoryId: cafe, monthlyLimit: 300000 });
  await s.budgets.create(userId, { categoryId: cats['Продукти'], monthlyLimit: 700000 });
  await s.budgets.create(userId, { categoryId: cats['Транспорт'], monthlyLimit: 150000 });
  await s.budgets.create(userId, { categoryId: cats['Розваги'], monthlyLimit: 150000 });

  const laptop = await s.goals.create(userId, {
    name: 'Новий ноутбук', description: 'MacBook Air для навчання і роботи', price: 5500000, currency: 'UAH', targetDate: addMonths(current, 5),
  });
  for (const v of [1200000, 800000, 1000000]) await s.goals.contribute(userId, laptop.id, { amount: v });
  const trip = await s.goals.create(userId, { name: 'Подорож до Карпат', price: 2000000, currency: 'UAH', targetDate: addMonths(current, 7) });
  await s.goals.contribute(userId, trip.id, { amount: 450000, note: 'перший внесок' });
  const cushion = await s.goals.create(userId, { name: 'Фінансова подушка', description: 'Три місяці витрат', price: 300000, currency: 'USD' });
  await s.goals.contribute(userId, cushion.id, { amount: 90000 });
  const phone = await s.goals.create(userId, { name: 'Навушники', price: 600000, currency: 'UAH' });
  await s.goals.contribute(userId, phone.id, { amount: 600000 });

  console.log('Демо-дані створено. Вхід: demo@fin.ua / demo12345');
}

main().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});
