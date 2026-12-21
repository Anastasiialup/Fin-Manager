import { buildCategorizer } from '../src/domain/import/categorizer';
import { createTestApp, type TestApp } from './helpers/db';

const PRIVAT_CSV = [
  'Виписка з Ваших карток за період 01.12.2026 - 15.12.2026',
  '',
  'Дата;Категорія;Картка;Опис операції;Сума в валюті картки;Валюта картки;Сума в валюті транзакції;Валюта транзакції;Залишок на кінець періоду;Валюта залишку',
  '14.12.2026 18:42;Продукти харчування і супермаркети;5168 **** 1111;АТБ-Маркет;-312,40;UAH;-312,40;UAH;10 000,00;UAH',
  '13.12.2026 09:10;Таксі;5168 **** 1111;"Bolt, поїздка";-145,00;UAH;-145,00;UAH;10 312,40;UAH',
  '12.12.2026 12:00;Кафе, бари, ресторани;5168 **** 1111;Кава;-50,00;UAH;-50,00;UAH;10 457,40;UAH',
  '12.12.2026 12:00;Кафе, бари, ресторани;5168 **** 1111;Кава;-50,00;UAH;-50,00;UAH;10 507,40;UAH',
  '10.12.2026 10:00;Зарахування;5168 **** 1111;Заробітна плата;25 000,00;UAH;25 000,00;UAH;10 557,40;UAH',
].join('\r\n');

describe('ланцюжок автокатегоризації', () => {
  const ctx = {
    categories: [
      { id: 1, name: 'Продукти', type: 'expense' as const },
      { id: 2, name: 'Транспорт', type: 'expense' as const },
      { id: 3, name: 'Кафе і ресторани', type: 'expense' as const },
      { id: 4, name: 'Зарплата', type: 'income' as const },
      { id: 5, name: 'Подарунки', type: 'expense' as const },
    ],
    rules: [{ pattern: 'АТБ', categoryId: 5 }],
  };
  const chain = buildCategorizer();

  it('правило користувача важливіше за MCC', () => {
    expect(chain.handle({ description: 'АТБ-Маркет', type: 'expense', mcc: 5411 }, ctx))
      .toEqual({ categoryId: 5, reason: 'Правило «АТБ»' });
  });

  it('далі за ланцюжком: MCC → категорія банку → ключові слова', () => {
    expect(chain.handle({ description: 'Shop 42', type: 'expense', mcc: 5411 }, ctx)).toMatchObject({ categoryId: 1, reason: 'MCC 5411' });
    expect(chain.handle({ description: 'ТОВ Ромашка', type: 'expense', bankCategory: 'Таксі' }, ctx)).toMatchObject({ categoryId: 2 });
    expect(chain.handle({ description: 'Coffee Point', type: 'expense' }, ctx)).toMatchObject({ categoryId: 3 });
    expect(chain.handle({ description: 'Заробітна плата', type: 'income' }, ctx)).toMatchObject({ categoryId: 4 });
    expect(chain.handle({ description: 'Щось незрозуміле', type: 'expense' }, ctx)).toBeNull();
  });

  it('не підставляє категорію іншого типу', () => {
    expect(chain.handle({ description: 'Сільпо', type: 'income' }, ctx)).toBeNull();
  });
});

describe('сервіс імпорту', () => {
  let app: TestApp;
  let user: number;
  let card: number;

  beforeAll(async () => {
    app = await createTestApp();
    user = await app.createUser('marta');
    card = await app.accountOf(user);
  });
  afterAll(() => app.close());

  it('попередній перегляд CSV з автокатегоріями, потім імпорт без дублікатів', async () => {
    const preview = await app.services.imports.previewCsv(user, { accountId: card, content: PRIVAT_CSV });
    expect(preview.rows).toHaveLength(5);
    const atb = preview.rows.find((r) => r.description === 'АТБ-Маркет')!;
    expect(atb).toMatchObject({ type: 'expense', amount: '312.40', duplicate: false });
    expect(atb.reason).toMatch(/Категорія банку/);
    expect(preview.rows.find((r) => r.type === 'income')!.reason).toMatch(/зарплат|Заробітн|Категорія банку/i);

    const commit = (rows = preview.rows) => app.services.imports.commit(user, {
      accountId: card, source: 'csv', rows: rows.map((r) => ({ ...r, amount: Math.round(Number(r.amount) * 100) })),
    });
    expect(await commit()).toEqual({ created: 5, skipped: 0 });
    expect(await commit()).toEqual({ created: 0, skipped: 5 });
    const again = await app.services.imports.previewCsv(user, { accountId: card, content: PRIVAT_CSV });
    expect(again.rows.every((r) => r.duplicate)).toBe(true);
    expect((await app.services.accounts.getOwned(user, card)).balance).toBe('24442.60');
  });

  it('імпорт з Monobank і перевірка валюти рахунку', async () => {
    const usd = await app.accountOf(user, 'USD');
    const preview = await app.services.imports.previewMonobank(user, {
      token: 'good-token-123', monoAccountId: 'acc-uah', from: '2026-12-01', to: '2026-12-31', accountId: card,
    });
    expect(preview.rows.map((r) => r.reason)).toEqual(expect.arrayContaining(['MCC 5411', 'MCC 4121']));
    const res = await app.services.imports.commit(user, {
      accountId: card,
      source: 'monobank',
      rows: preview.rows.map((r) => ({ ...r, amount: Math.round(Number(r.amount) * 100) })),
    });
    expect(res.created).toBe(3);
    await expect(app.services.imports.previewCsv(user, { accountId: usd, content: PRIVAT_CSV }))
      .rejects.toMatchObject({ status: 400 });
  });

  it('правила користувача застосовуються до наступних імпортів', async () => {
    const gifts = await app.services.categories.create(user, {
      name: 'Подарунки', type: 'expense', color: '#aa0000', isSavings: false,
    });
    const rule = await app.services.imports.createRule(user, { pattern: 'bolt', categoryId: gifts.id });
    expect(await app.services.imports.suggest(user, 'BOLT поїздка', 'expense')).toMatchObject({ categoryId: gifts.id });
    expect((await app.services.imports.listRules(user))[0]).toMatchObject({ pattern: 'bolt', categoryName: 'Подарунки' });
    await app.services.imports.removeRule(user, rule.id);
    await expect(app.services.imports.removeRule(user, rule.id)).rejects.toMatchObject({ status: 404 });
  });

  it('не приймає чужу категорію при імпорті', async () => {
    const other = await app.createUser('nazar');
    const foreignCat = (await app.services.categories.list(other))[3].id;
    await expect(app.services.imports.commit(user, {
      accountId: card,
      source: 'csv',
      rows: [{
        externalId: 'csv:x1', occurredOn: '2026-12-01', type: 'expense', amount: 100, description: 'x', categoryId: foreignCat,
      }],
    })).rejects.toMatchObject({ status: 400 });
  });
});
