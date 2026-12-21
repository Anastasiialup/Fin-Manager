/* eslint-disable no-console, no-await-in-loop */
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { getDb } from '../database/drizzle';
import { users } from '../database/schema';
import { RatesService, type RatesProvider } from '../src/server/modules/rates/rates.service';
import { buildServices } from '../src/server/services';
import { addMonths, monthStart, todayISO } from '../src/shared/dates';

/*
 * Демо-дані для показу на захисті: npm run db:seed
 * Створює в базі Neon користувача demo@fin.ua / demo12345 з історією за 12 місяців,
 * рахунками, скарбничками, регулярними платежами, бюджетами й цілями.
 * Інші користувачі й їхні дані не змінюються.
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

// детермінований генератор: демо-дані однакові при кожному запуску
let seed = 42;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const between = (min: number, max: number) => Math.round((min + rnd() * (max - min)) * 100);

async function main() {
  const db = getDb();
  const s = buildServices(db, {
    rates: new RatesService(offline),
    storage: { upload: async () => { throw new Error('offline'); } },
  });

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, 'demo@fin.ua'));
  if (existing) await s.users.deleteAccount(existing.id);
  const userId = await s.users.register({ username: 'Анастасія', email: 'demo@fin.ua', password: 'demo12345' });

  const cats = Object.fromEntries((await s.categories.list(userId)).map((c) => [c.name, c.id]));
  const accs = await s.accounts.list(userId);
  const card = accs.find((a) => a.name === 'Картка')!.id;
  const cash = accs.find((a) => a.name === 'Готівка')!.id;
  await s.accounts.update(userId, card, { name: 'Monobank Black', openingBalance: 1250000 });
  await s.accounts.update(userId, cash, { openingBalance: 320000 });
  const usd = (await s.accounts.create(userId, { name: 'Доларовий рахунок', type: 'card', currency: 'USD', color: '#3f6b5a' })).id;
  const deposit = (await s.accounts.create(userId, {
    name: 'Депозит ПриватБанк', type: 'deposit', currency: 'UAH', color: '#7a5b2e', openingBalance: 4000000,
  })).id;

  const add = (type: 'income' | 'expense', amount: number, occurredOn: string, category: string | null, description: string, accountId = card) => (
    s.transactions.create(userId, {
      amount, accountId, type, occurredOn, categoryId: category ? cats[category] : null, description,
    })
  );

  const today = todayISO();
  const current = monthStart(today);
  for (let m = 11; m >= 1; m -= 1) {
    const start = addMonths(current, -m);
    const day = (d: number) => `${start.slice(0, 8)}${String(d).padStart(2, '0')}`;
    await add('income', 3800000 + (m < 6 ? 400000 : 0), day(5), 'Зарплата', 'Зарплата');
    if (m % 3 === 0) await add('income', between(250, 400), day(20), 'Інші доходи', 'Фриланс: верстка лендингу', usd);
    await add('expense', between(7800, 8200), day(3), 'Житло і комуналка', 'Оренда та комуналка');
    for (const d of [2, 9, 16, 23]) await add('expense', between(1100, 1900), day(d), 'Продукти', d === 2 ? 'Сільпо' : 'АТБ');
    for (const d of [4, 12, 19, 26]) await add('expense', between(120, 380), day(d), 'Транспорт', d % 2 ? 'Uklon' : 'Поповнення проїзного');
    for (const d of [7, 21]) await add('expense', between(350, 900), day(d), 'Кафе і ресторани', d % 2 ? 'Вечеря з друзями' : 'Кава й обід');
    await add('expense', between(300, 600), day(14), 'Кафе і ресторани', 'Кава на винос', cash);
    if (m % 2 === 1) await add('expense', between(600, 1500), day(15), 'Здоров\'я', 'Аптека');
    await add('expense', between(400, 1400), day(18), 'Розваги', m % 2 ? 'Кіно' : 'Концерт');
  }

  // скарбнички — як «банки» Monobank: одна із заокругленням витрат, друга заблокована
  const laptopJar = (await s.accounts.create(userId, {
    name: 'На ноутбук', type: 'jar', currency: 'UAH', color: '#b07a1e', targetAmount: 5500000, roundUpSourceId: card, roundUpStep: 10,
  })).id;
  const reserve = (await s.accounts.create(userId, {
    name: 'Недоторканий запас', type: 'jar', currency: 'UAH', color: '#1d4734', targetAmount: 10000000,
  })).id;
  for (const [m, amount] of [[4, 1200000], [3, 800000], [2, 1000000]] as const) {
    await s.accounts.transfer(userId, {
      fromAccountId: card, toAccountId: laptopJar, amount, occurredOn: `${addMonths(current, -m).slice(0, 8)}06`, note: 'Відкладаю на ноутбук',
    }, { kind: 'goal' });
  }
  await s.accounts.transfer(userId, {
    fromAccountId: card, toAccountId: reserve, amount: 2500000, occurredOn: `${addMonths(current, -2).slice(0, 8)}06`,
  });
  await s.accounts.setLock(userId, reserve, { locked: true, lockedUntil: addMonths(current, 6) });

  // поточний місяць: після створення скарбнички — щоб спрацювало заокруглення
  const days = Number(today.slice(8, 10));
  const cm = (d: number) => `${current.slice(0, 8)}${String(Math.min(d, days)).padStart(2, '0')}`;
  for (const d of [1, 3, 7, 8, 10, 13, 14]) {
    if (d <= days) await add('expense', between(350, 900), cm(d), 'Кафе і ресторани', d % 2 ? 'Вечеря з друзями' : 'Кава й обід');
  }
  if (days >= 2) await add('expense', between(1100, 1900), cm(2), 'Продукти', 'Сільпо');
  if (days >= 9) await add('expense', between(1100, 1900), cm(9), 'Продукти', 'АТБ');
  if (days >= 4) await add('expense', between(120, 380), cm(4), 'Транспорт', 'Uklon');
  await s.accounts.transfer(userId, { fromAccountId: card, toAccountId: cash, amount: 200000, occurredOn: cm(1), note: 'Зняття готівки' });

  // регулярні платежі: зарплата й оренда цього місяця створюються автоматично
  const startOf = (d: number) => `${current.slice(0, 8)}${String(d).padStart(2, '0')}`;
  await s.recurring.create(userId, {
    accountId: card, categoryId: cats['Зарплата'], type: 'income', amount: 4200000, description: 'Зарплата', frequency: 'monthly', interval: 1, startOn: startOf(5),
  });
  await s.recurring.create(userId, {
    accountId: card, categoryId: cats['Житло і комуналка'], type: 'expense', amount: 800000, description: 'Оренда квартири', frequency: 'monthly', interval: 1, startOn: startOf(3),
  });
  await s.recurring.create(userId, {
    accountId: card, categoryId: cats['Розваги'], type: 'expense', amount: 29900, description: 'Netflix', frequency: 'monthly', interval: 1, startOn: startOf(12),
  });
  await s.recurring.create(userId, {
    accountId: card, categoryId: cats['Розваги'], type: 'expense', amount: 9900, description: 'Spotify', frequency: 'monthly', interval: 1, startOn: startOf(20),
  });
  await s.recurring.create(userId, {
    accountId: card, categoryId: cats['Здоров\'я'], type: 'expense', amount: 75000, description: 'Спортзал', frequency: 'monthly', interval: 1, startOn: startOf(1),
  });
  await s.recurring.create(userId, {
    accountId: card, categoryId: null, type: 'expense', amount: 120000, description: 'Страховка авто', frequency: 'yearly', interval: 1, startOn: addMonths(current, 2),
  });

  await s.budgets.create(userId, { categoryId: cats['Кафе і ресторани'], monthlyLimit: 300000 });
  await s.budgets.create(userId, { categoryId: cats['Продукти'], monthlyLimit: 700000 });
  await s.budgets.create(userId, { categoryId: cats['Транспорт'], monthlyLimit: 150000 });
  await s.budgets.create(userId, { categoryId: cats['Розваги'], monthlyLimit: 150000 });

  await s.goals.create(userId, {
    name: 'Новий ноутбук', description: 'MacBook Air для навчання і роботи', price: 5500000, currency: 'UAH', targetDate: addMonths(current, 5), jarAccountId: laptopJar,
  });
  const trip = await s.goals.create(userId, { name: 'Подорож до Карпат', price: 2000000, currency: 'UAH', targetDate: addMonths(current, 7) });
  await s.goals.contribute(userId, trip.id, { amount: 450000, note: 'перший внесок' });
  await s.goals.create(userId, {
    name: 'Фінансова подушка', description: 'Шість місяців витрат', price: 10000000, currency: 'UAH', jarAccountId: reserve,
  });

  await s.imports.createRule(userId, { pattern: 'uklon', categoryId: cats['Транспорт'] });
  await s.imports.createRule(userId, { pattern: 'сільпо', categoryId: cats['Продукти'] });

  console.log(`Демо-дані створено (депозит #${deposit}). Вхід: demo@fin.ua / demo12345`);
}

main().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});
