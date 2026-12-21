import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestApp, type TestApp } from '../helpers/db';
import { exporterFor } from 'server/modules/reports/exporters';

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

describe('звіти (Builder + Strategy)', () => {
  it('будівельник збирає лише обрані розділи', async () => {
    const r = await app.services.reports().forPeriod('2026-11-01', '2026-12-31').with('summary').build(user);
    expect(r.summary).toMatchObject({ income: 4000000, expense: 1585000, net: 2415000, transactions: 4 });
    expect(r.monthly).toBeUndefined();
    expect(r.accounts).toBeUndefined();
    expect(() => app.services.reports().forPeriod('2026-12-31', '2026-01-01')).toThrow(/раніший/);
    await expect(app.services.reports().build(user)).rejects.toMatchObject({ status: 400 });
  });

  it('CSV-експортер', async () => {
    const r = await app.services.reports().forPeriod('2026-11-01', '2026-12-31')
      .with('summary', 'monthly', 'categories', 'accounts', 'top').build(user);
    const file = await exporterFor('csv').export(r);
    const text = file.body.toString('utf8');
    expect(file.fileName).toBe('fin-report-2026-11-01_2026-12-31.csv');
    expect(text).toContain('Доходи;40000,00');
    expect(text).toContain('Листопад 2026;40000,00;12000,00;28000,00');
    expect(text).toContain('Житло і комуналка;12000,00');
    expect(text).toContain('Вечеря «Пузата хата»');
  });

  it('PDF-експортер створює коректний PDF з кирилицею', async () => {
    const r = await app.services.reports().forPeriod('2026-11-01', '2026-12-31')
      .with('summary', 'monthly', 'categories', 'accounts', 'top').build(user);
    const file = await exporterFor('pdf').export(r);
    expect(file.contentType).toBe('application/pdf');
    expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');
    const dir = mkdtempSync(join(tmpdir(), 'fin-'));
    const path = join(dir, 'r.pdf');
    writeFileSync(path, file.body);
    let text = '';
    try {
      text = execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' });
    } catch {
      return; // pdftotext не встановлено — перевірки вмісту пропускаємо
    }
    expect(text).toContain('Фінансовий звіт');
    expect(text).toContain('Житло і комуналка');
    expect(text).toContain('Сільпо');
  });

  it('невідомий формат', () => {
    expect(() => exporterFor('docx')).toThrow(/формат/);
  });
});
