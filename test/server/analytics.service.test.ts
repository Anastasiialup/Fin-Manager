import { createTestApp, type TestApp } from '../helpers/db';

let app: TestApp;
let user: number;

const add = async (type: 'income' | 'expense', amount: number, occurredOn: string, categoryId: number | null = null) => (
  app.services.transactions.create(user, {
    amount, accountId: await app.accountOf(user), type, occurredOn, categoryId, description: type === 'income' ? 'Зарплата' : null,
  } as never)
);

beforeAll(async () => {
  app = await createTestApp();
  user = await app.createUser('analyst');
  const cats = await app.services.categories.list(user);
  const id = (name: string) => cats.find((c) => c.name === name)!.id;

  // три попередні місяці: дохід 40 000, кафе 2 000, продукти 8 000
  for (const m of ['2026-09', '2026-10', '2026-11']) {
    // eslint-disable-next-line no-await-in-loop
    await add('income', 4000000, `${m}-05`, id('Зарплата'));
    // eslint-disable-next-line no-await-in-loop
    await add('expense', 200000, `${m}-12`, id('Кафе і ресторани'));
    // eslint-disable-next-line no-await-in-loop
    await add('expense', 800000, `${m}-15`, id('Продукти'));
  }
  // поточний місяць (сьогодні 15 грудня): кафе різко зросло
  await add('income', 4000000, '2026-12-05', id('Зарплата'));
  await add('expense', 700000, '2026-12-10', id('Кафе і ресторани'));
  await add('expense', 400000, '2026-12-11', id('Продукти'));
  await add('expense', 500000, '2026-12-12', id('Заощадження'));
  await app.services.budgets.create(user, { categoryId: id('Кафе і ресторани'), monthlyLimit: 500000 });
  await app.services.goals.create(user, { name: 'Подушка безпеки', price: 10000000, currency: 'UAH' });
});
afterAll(() => app.close());

describe('аналітика', () => {
  it('будує дашборд поточного місяця', async () => {
    const d = await app.services.analytics.dashboard(user, '2026-12-15');
    expect(d.month).toBe('2026-12');
    expect(d.series).toHaveLength(12);
    expect(d.current).toMatchObject({ income: 4000000, expense: 1600000, net: 2400000, savingsRate: 60 });
    expect(d.changes.expense).toBe(60); // 16 000 проти 10 000
    expect(d.balance).toBe(4 * 4000000 - 3 * 1000000 - 1600000);
    expect(d.available).toBe(d.balance);
    expect(d.accounts.map((a) => a.name)).toEqual(['Картка', 'Готівка']);
    expect(d.cashflow).toHaveLength(6);
    expect(d.cashflow[0].month).toBe('2027-01');
    // базовий рівень: середнє за 3 попередні місяці (дохід 40 000, витрати 10 000)
    expect(d.cashflow[0]).toMatchObject({ income: 4000000, expense: 1000000 });
    expect(d.cashflow[5].balance).toBe(d.balance + 6 * 3000000);
    expect(d.breakdown[0]).toMatchObject({ name: 'Кафе і ресторани', total: 700000 });
    expect(d.anomalies.map((a) => a.name)).toContain('Кафе і ресторани');
    expect(d.budgets[0]).toMatchObject({ status: 'over', spent: 700000 });
    expect(d.forecast.projected).toBeGreaterThan(1600000);
    expect(d.goals[0].eta).not.toBeNull();
    expect(d.recent).toHaveLength(6);
    const titles = d.insights.map((i) => i.title);
    expect(titles).toEqual(expect.arrayContaining(['Прогноз на кінець місяця', 'Бюджет «Кафе і ресторани»']));
  });

  it('не рахує двічі операції, які вже заплановані регулярним платежем', async () => {
    await app.services.recurring.create(user, {
      accountId: await app.accountOf(user),
      type: 'income',
      amount: 4000000,
      description: 'Зарплата',
      frequency: 'monthly',
      interval: 1,
      startOn: '2027-01-05',
    });
    const d = await app.services.analytics.dashboard(user, '2026-12-15');
    // історичні «Зарплата» виключено з базового рівня, тож у січні дохід = 40 000, а не 80 000
    expect(d.cashflow[0].income).toBe(4000000);
  });

  it('формує річний звіт', async () => {
    const r = await app.services.analytics.yearReport(user, 2026);
    expect(r.totals.income).toBe(16000000);
    expect(r.totals.expense).toBe(4600000);
    expect(r.totals.savingsRate).toBeCloseTo(71.3, 1);
    expect(r.series.find((p) => p.month === '2026-10')).toMatchObject({ income: 4000000, expense: 1000000 });
    expect(r.expenseByCategory[0].name).toBe('Продукти');
    expect(r.incomeByCategory).toHaveLength(1);
    expect(r.availableYears).toEqual([2026]);
  });

  it('коректно працює для нового користувача без даних', async () => {
    const empty = await app.createUser('empty');
    const d = await app.services.analytics.dashboard(empty, '2026-12-15');
    expect(d.current).toMatchObject({ income: 0, expense: 0, savingsRate: null });
    expect(d.insights).toEqual([]);
  });
});
