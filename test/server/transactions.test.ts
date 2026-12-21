import { createTestApp, type TestApp } from '../helpers/db';

let app: TestApp;
let anna: number;
let bob: number;
let food: number;
let salary: number;

beforeAll(async () => {
  app = await createTestApp();
  anna = await app.createUser('anna');
  bob = await app.createUser('bob');
  const cats = await app.services.categories.list(anna);
  food = cats.find((c) => c.name === 'Продукти')!.id;
  salary = cats.find((c) => c.name === 'Зарплата')!.id;
});
afterAll(() => app.close());

const create = async (userId: number, over: Record<string, unknown> = {}) => {
  const { currency = 'UAH', ...rest } = over as { currency?: string };
  return app.services.transactions.create(userId, {
    amount: 10000,
    accountId: await app.accountOf(userId, currency),
    type: 'expense',
    occurredOn: '2026-12-01',
    categoryId: null,
    description: null,
    ...rest,
  } as never);
};

describe('операції', () => {
  it('зберігає суму в базовій валюті та курс', async () => {
    const tx = await create(anna, { amount: 2000, currency: 'USD', type: 'income', categoryId: salary });
    expect(tx).toMatchObject({ amount: '20.00', currency: 'USD', amountBase: '830.00', categoryName: 'Зарплата' });
    expect(Number(tx.rate)).toBeCloseTo(41.5);
  });

  it('не дає записати дохід у категорію витрат', async () => {
    await expect(create(anna, { type: 'income', categoryId: food })).rejects.toMatchObject({ status: 400 });
  });

  it('ізолює дані користувачів (IDOR із v1 закрито)', async () => {
    const own = await create(anna, { description: 'секрет Анни' });
    await expect(app.services.transactions.getOwned(bob, own.id)).rejects.toMatchObject({ status: 404 });
    await expect(app.services.transactions.update(bob, own.id, { amount: 1 } as never)).rejects.toMatchObject({ status: 404 });
    await expect(app.services.transactions.remove(bob, own.id)).rejects.toMatchObject({ status: 404 });
    const bobsList = await app.services.transactions.list(bob, { page: 1, pageSize: 20, sort: 'occurredOn', order: 'desc' });
    expect(bobsList.items).toHaveLength(0);
    // чужа категорія теж недоступна
    await expect(create(bob, { categoryId: food })).rejects.toMatchObject({ status: 404 });
  });

  it('ігнорує спроби змінити службові поля (mass assignment)', async () => {
    const tx = await create(anna);
    const updated = await app.services.transactions.update(anna, tx.id, {
      description: 'оновлено', userId: bob, amountBase: '1.00',
    } as never);
    expect(updated.description).toBe('оновлено');
    expect(updated.amountBase).toBe('100.00');
    const { rows } = await app.pg.query<{ userId: number }>('SELECT "userId" FROM "FinancialRecord" WHERE id = $1', [tx.id]);
    expect(rows[0].userId).toBe(anna);
  });

  it('перераховує базову суму при переносі на рахунок в іншій валюті', async () => {
    const tx = await create(anna, { amount: 1000 });
    const eurAccount = await app.accountOf(anna, 'EUR');
    const updated = await app.services.transactions.update(anna, tx.id, { accountId: eurAccount } as never);
    expect(updated).toMatchObject({ currency: 'EUR', amountBase: '450.00', accountId: eurAccount });
    await expect(app.services.transactions.update(anna, tx.id, { currency: 'USD' } as never)).rejects.toMatchObject({ status: 400 });
  });

  it('фільтрує, сортує, рахує підсумки й пагінує на сервері', async () => {
    const carol = await app.createUser('carol');
    const cats = await app.services.categories.list(carol);
    const cafe = cats.find((c) => c.name === 'Кафе і ресторани')!.id;
    await create(carol, { amount: 50000, type: 'income', occurredOn: '2026-11-05', description: 'Зарплата листопад' });
    await create(carol, { amount: 12000, occurredOn: '2026-11-10', categoryId: cafe, description: 'Піца' });
    await create(carol, { amount: 3000, occurredOn: '2026-12-02', categoryId: cafe, description: 'Кава 100%' });
    await create(carol, { amount: 7000, occurredOn: '2026-12-03', description: 'Таксі' });

    const svc = app.services.transactions;
    const base = { page: 1, pageSize: 20, sort: 'occurredOn', order: 'desc' } as const;

    const all = await svc.list(carol, base);
    expect(all.total).toBe(4);
    expect(all.items[0].description).toBe('Таксі');
    expect(all.totals).toEqual({ income: '500.00', expense: '220.00' });

    expect((await svc.list(carol, { ...base, type: 'expense', sort: 'amountBase', order: 'asc' })).items.map((i) => i.amount))
      .toEqual(['30.00', '70.00', '120.00']);
    expect((await svc.list(carol, { ...base, categoryId: cafe })).total).toBe(2);
    expect((await svc.list(carol, { ...base, categoryId: 'none' })).total).toBe(2);
    expect((await svc.list(carol, { ...base, from: '2026-12-01', to: '2026-12-31' })).total).toBe(2);
    // пошук і за описом, і за назвою категорії; символ % екранується
    expect((await svc.list(carol, { ...base, q: 'ресторан' })).total).toBe(2);
    expect((await svc.list(carol, { ...base, q: '100%' })).total).toBe(1);

    const page2 = await svc.list(carol, { ...base, pageSize: 5, page: 1 });
    expect(page2.items).toHaveLength(4);
    const tiny = await svc.list(carol, { ...base, pageSize: 5, page: 2 });
    expect(tiny.items).toHaveLength(0);
    expect(tiny.total).toBe(4);
  });

  it('вивантажує CSV для Excel', async () => {
    const dave = await app.createUser('dave');
    await create(dave, { amount: 123456, description: 'Ремонт; «кухня»' });
    const csv = await app.services.transactions.exportCsv(dave, {});
    expect(csv.startsWith('\uFEFFДата;Тип;Рахунок;Категорія')).toBe(true);
    expect(csv).toContain('2026-12-01;Витрата;Картка;;"Ремонт; «кухня»";1234,56;UAH;1234,56;1,00000000');
  });

  it('перераховує всі суми при зміні базової валюти', async () => {
    const eve = await app.createUser('eve');
    await create(eve, { amount: 41500 });
    await app.services.users.updateProfile(eve, { baseCurrency: 'USD' });
    const list = await app.services.transactions.list(eve, { page: 1, pageSize: 20, sort: 'occurredOn', order: 'desc' });
    expect(list.baseCurrency).toBe('USD');
    expect(list.items[0].amountBase).toBe('10.00');
  });

  it('повертає 404 для неіснуючої операції', async () => {
    await expect(app.services.transactions.remove(anna, 999999)).rejects.toMatchObject({ status: 404 });
  });
});
