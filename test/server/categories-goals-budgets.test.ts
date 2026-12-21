import { createTestApp, type TestApp } from '../helpers/db';
import { DEFAULT_CATEGORIES } from 'server/modules/categories/categories.service';

let app: TestApp;
let anna: number;
let bob: number;

beforeAll(async () => {
  app = await createTestApp();
  anna = await app.createUser('anna');
  bob = await app.createUser('bob');
});
afterAll(() => app.close());

describe('категорії', () => {
  it('новий користувач отримує набір категорій за замовчуванням', async () => {
    const list = await app.services.categories.list(anna);
    expect(list).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(list.filter((c) => c.isSavings).map((c) => c.name)).toEqual(['Заощадження']);
  });

  it('не дозволяє дублікати назв (без урахування регістру)', async () => {
    await expect(app.services.categories.create(anna, {
      name: 'продукти', type: 'expense', color: '#000000', isSavings: false,
    })).rejects.toMatchObject({ status: 409 });
  });

  it('при видаленні категорії операції залишаються без категорії', async () => {
    const cat = await app.services.categories.create(anna, {
      name: 'Подорожі', type: 'expense', color: '#123456', isSavings: false,
    });
    const tx = await app.services.transactions.create(anna, {
      amount: 500, accountId: await app.accountOf(anna), type: 'expense', occurredOn: '2026-12-01', categoryId: cat.id,
    } as never);
    await app.services.categories.remove(anna, cat.id);
    expect((await app.services.transactions.getOwned(anna, tx.id)).categoryId).toBeNull();
  });

  it('не дає змінити тип категорії з операціями та чужі категорії', async () => {
    const cat = (await app.services.categories.list(anna)).find((c) => c.name === 'Транспорт')!;
    await app.services.transactions.create(anna, {
      amount: 500, accountId: await app.accountOf(anna), type: 'expense', occurredOn: '2026-12-01', categoryId: cat.id,
    } as never);
    await expect(app.services.categories.update(anna, cat.id, { type: 'income' })).rejects.toMatchObject({ status: 409 });
    await expect(app.services.categories.update(bob, cat.id, { name: 'хак' })).rejects.toMatchObject({ status: 404 });
    expect((await app.services.categories.update(anna, cat.id, { color: '#ffffff' })).color).toBe('#ffffff');
  });
});

describe('цілі', () => {
  it('накопичує внески та автоматично позначає ціль досягнутою', async () => {
    const goal = await app.services.goals.create(anna, { name: 'Ноутбук', price: 3000000, currency: 'UAH' });
    expect(goal).toMatchObject({ saved: '0.00', progress: 0, status: 'not_completed' });

    let g = await app.services.goals.contribute(anna, goal.id, { amount: 1000000 });
    expect(g.progress).toBeCloseTo(1 / 3);
    g = await app.services.goals.contribute(anna, goal.id, { amount: 2000000, note: 'премія' });
    expect(g).toMatchObject({ status: 'achieved', saved: '30000.00', progress: 1 });
    expect(g.achievedAt).not.toBeNull();

    // зняття повертає ціль у роботу
    g = await app.services.goals.contribute(anna, goal.id, { amount: -500000 });
    expect(g.status).toBe('not_completed');
    await expect(app.services.goals.contribute(anna, goal.id, { amount: -9999999 })).rejects.toMatchObject({ status: 400 });
    expect(await app.services.goals.listContributions(anna, goal.id)).toHaveLength(3);
  });

  it('оновлює статус за id з URL і не дає доступу до чужих цілей', async () => {
    const goal = await app.services.goals.create(anna, { name: 'Відпустка', price: 100, currency: 'EUR' });
    expect((await app.services.goals.update(anna, goal.id, { status: 'achieved' })).status).toBe('achieved');
    expect((await app.services.goals.update(anna, goal.id, { name: 'Море', price: 200 })).price).toBe('2.00');
    await expect(app.services.goals.getOwned(bob, goal.id)).rejects.toMatchObject({ status: 404 });
    await expect(app.services.goals.remove(bob, goal.id)).rejects.toMatchObject({ status: 404 });
    await app.services.goals.remove(anna, goal.id);
    expect((await app.services.goals.list(anna)).find((x) => x.id === goal.id)).toBeUndefined();
  });
});

describe('бюджети', () => {
  it('рахує витрати місяця та статус', async () => {
    const cafe = (await app.services.categories.list(anna)).find((c) => c.name === 'Кафе і ресторани')!;
    const budget = await app.services.budgets.create(anna, { categoryId: cafe.id, monthlyLimit: 100000 });
    await app.services.transactions.create(anna, {
      amount: 90000, accountId: await app.accountOf(anna), type: 'expense', occurredOn: '2026-12-03', categoryId: cafe.id,
    } as never);
    await app.services.transactions.create(anna, {
      amount: 50000, accountId: await app.accountOf(anna), type: 'expense', occurredOn: '2026-11-20', categoryId: cafe.id,
    } as never);

    const [view] = await app.services.budgets.overview(anna, '2026-12-15');
    expect(view).toMatchObject({ id: budget.id, spent: 90000, limit: 100000, status: 'warning' });

    await expect(app.services.budgets.create(anna, { categoryId: cafe.id, monthlyLimit: 1 })).rejects.toMatchObject({ status: 409 });
    const salary = (await app.services.categories.list(anna)).find((c) => c.name === 'Зарплата')!;
    await expect(app.services.budgets.create(anna, { categoryId: salary.id, monthlyLimit: 1 })).rejects.toMatchObject({ status: 400 });

    await app.services.budgets.update(anna, budget.id, { monthlyLimit: 50000 });
    expect((await app.services.budgets.overview(anna, '2026-12-15'))[0].status).toBe('over');
    await expect(app.services.budgets.remove(bob, budget.id)).rejects.toMatchObject({ status: 404 });
    await app.services.budgets.remove(anna, budget.id);
    expect(await app.services.budgets.overview(anna, '2026-12-15')).toHaveLength(0);
  });
});
