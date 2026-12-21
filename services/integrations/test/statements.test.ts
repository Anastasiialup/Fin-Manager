import { parseCsvLine, parseStatementCsv } from '../src/statements/csv';
import { kyivDayBoundary, MonobankClient } from '../src/statements/monobank';
import { fakeMonobankFetch } from './fakes';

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

describe('розбір CSV', () => {
  it('розбирає рядок з лапками', () => {
    expect(parseCsvLine('a;"b; c";"d ""e"""', ';')).toEqual(['a', 'b; c', 'd "e"']);
  });

  it('читає виписку Приват24: колонки за назвами, суми з пробілами і комою', () => {
    const rows = parseStatementCsv(PRIVAT_CSV, 'UAH');
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({
      occurredOn: '2026-12-14', amount: -31240, currency: 'UAH', description: 'АТБ-Маркет', bankCategory: 'Продукти харчування і супермаркети',
    });
    expect(rows[1].description).toBe('Bolt, поїздка');
    expect(rows[4].amount).toBe(2500000);
    // дві однакові кави мають різні ідентифікатори, але стабільні між імпортами
    expect(rows[2].externalId).not.toBe(rows[3].externalId);
    expect(parseStatementCsv(PRIVAT_CSV, 'UAH')[2].externalId).toBe(rows[2].externalId);
  });

  it('підтримує англійські заголовки, кому як роздільник і формат 1,234.56', () => {
    const rows = parseStatementCsv('Date,Description,Amount,Currency\n2026-12-01,Coffee,"-1,234.56",usd\n', 'UAH');
    expect(rows[0]).toMatchObject({ occurredOn: '2026-12-01', amount: -123456, currency: 'USD' });
  });

  it('повідомляє про файл без потрібних колонок', () => {
    expect(() => parseStatementCsv('Назва;Ціна\nx;1', 'UAH')).toThrow(/Дата/);
    expect(() => parseStatementCsv('Дата;Сума\nне дата;abc', 'UAH')).toThrow(/жодної/);
  });
});

describe('адаптер Monobank', () => {
  const client = new MonobankClient(fakeMonobankFetch);

  it('перетворює рахунки й виписку у внутрішній формат', async () => {
    const accounts = await client.accounts('good-token-123');
    expect(accounts).toEqual([
      { id: 'acc-uah', currency: 'UAH', balance: '12345.00', title: 'Картка •••• 1234' },
      { id: 'acc-usd', currency: 'USD', balance: '100.00', title: 'Картка •••• 9876' },
      { id: 'jar-1', currency: 'UAH', balance: '5000.00', title: 'Банка «На відпустку»' },
    ]);
    const rows = await client.statement('good-token-123', 'acc-uah', '2026-12-01', '2026-12-31', 'UAH');
    expect(rows[0]).toMatchObject({ externalId: 'mono:m1', amount: -45050, mcc: 5411, occurredOn: '2026-12-15' });
    expect(rows[2].description).toBe('Від: Олена П. — борг');
  });

  it('обробляє помилки API та обмеження періоду', async () => {
    await expect(client.accounts('bad-token-123')).rejects.toMatchObject({ code: 'MONOBANK_TOKEN' });
    const limited = new MonobankClient(async () => new Response('{}', { status: 429 }));
    await expect(limited.accounts('token-123456')).rejects.toMatchObject({ status: 429 });
    await expect(client.statement('t-123456789', 'acc-uah', '2026-10-01', '2026-12-31', 'UAH')).rejects.toMatchObject({ status: 400 });
    await expect(client.accounts('  ')).rejects.toMatchObject({ status: 400 });
  });

  it('межі дня за київським часом враховують літній час', () => {
    expect(kyivDayBoundary('2026-12-15', false)).toBe(Date.parse('2026-12-14T22:00:00Z') / 1000);
    expect(kyivDayBoundary('2026-07-15', false)).toBe(Date.parse('2026-07-14T21:00:00Z') / 1000);
  });
});
