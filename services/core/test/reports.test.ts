import { createTestApp, type TestApp } from './helpers/db';

let app: TestApp;
let user: number;

beforeAll(async () => {
  app = await createTestApp();
  user = await app.createUser('report');
  const card = await app.accountOf(user);
  const cats = await app.services.categories.list(user);
  const id = (n: string) => cats.find((c) => c.name === n)!.id;
  const add = (type: 'income' | 'expense', amount: number, occurredOn: string, cat: string, description: string) => (
    app.services.transactions.create(user, {
      amount, accountId: card, type, occurredOn, categoryId: id(cat), description,
    } as never)
  );
  await add('income', 4000000, '2026-11-05', 'Зарплата', 'Зарплата');
  await add('expense', 1200000, '2026-11-10', 'Житло і комуналка', 'Оренда');
  await add('expense', 85000, '2026-12-03', 'Кафе і ресторани', 'Вечеря «Пузата хата»');
  await add('expense', 300000, '2026-12-04', 'Продукти', 'Сільпо');
});
afterAll(() => app.close());

describe('звіти: Builder в основному сервісі', () => {
  it('будівельник збирає лише обрані розділи', async () => {
    const r = await app.services.reports().forPeriod('2026-11-01', '2026-12-31').with('summary').build(user);
    expect(r.summary).toMatchObject({ income: 4000000, expense: 1585000, net: 2415000, transactions: 4 });
    expect(r.monthly).toBeUndefined();
    expect(r.accounts).toBeUndefined();
    expect(() => app.services.reports().forPeriod('2026-12-31', '2026-01-01')).toThrow(/раніший/);
    await expect(app.services.reports().build(user)).rejects.toMatchObject({ status: 400 });
  });

  it('передає зібраний звіт рендереру сервісу інтеграцій', async () => {
    const r = await app.services.reports().forPeriod('2026-11-01', '2026-12-31').with('summary', 'categories').build(user);
    const file = await app.services.renderer.render('csv', r);
    expect(file.fileName).toBe('fin-report-2026-11-01_2026-12-31.csv');
    expect(file.body.toString('utf8')).toContain('Житло і комуналка;12000,00');
  });
});
