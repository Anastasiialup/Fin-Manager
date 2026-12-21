import 'reflect-metadata';
import { IntegrationsModule } from '@fin/integrations/src/app.module';
import { MonobankClient } from '@fin/integrations/src/statements/monobank';
import { fakeMonobankFetch, SAMPLE_REPORT } from '@fin/integrations/test/fakes';
import { configureService } from '@fin/service-kit/bootstrap';
import { RatesService } from '@fin/shared/rates';
import { serviceSecret } from '@fin/shared/service-auth';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IntegrationsClient } from '../src/integrations/integrations.client';
import { FakeRatesProvider } from './helpers/db';

/*
 * Контрактний тест між сервісами: HTTP-клієнт основного сервісу проти справжнього
 * сервісу інтеграцій, запущеного на випадковому порту. Якщо один бік змінить формат
 * запиту чи відповіді, цей тест впаде раніше, ніж це помітить користувач.
 */

const env = { AUTH_SECRET: 'contract-test-secret-0123456789' };
const secret = serviceSecret(env);
let app: INestApplication;
let client: IntegrationsClient;
const stored: string[] = [];

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [IntegrationsModule.register({
      rates: new RatesService(new FakeRatesProvider()),
      monobank: new MonobankClient(fakeMonobankFetch),
      storage: { upload: async ({ folder, fileName }) => { stored.push(`${folder}/${fileName}`); return `https://ik.example${folder}/${fileName}`; } },
    })],
  }).compile();
  app = configureService(moduleRef.createNestApplication({ bodyParser: false }), { callers: ['core', 'web'], requireUser: false }, env);
  await app.listen(0);
  client = new IntegrationsClient(await app.getUrl(), secret);
});
afterAll(() => app.close());

describe('контракт: основний сервіс → сервіс інтеграцій', () => {
  it('курси валют', async () => {
    const table = await client.rates.fetchRates('USD');
    expect(table).toMatchObject({ base: 'USD', rates: { UAH: 41.5 } });
  });

  it('виписки Monobank і CSV', async () => {
    expect(await client.statements.monobankAccounts('good-token-123')).toHaveLength(3);
    const rows = await client.statements.monobankStatement({
      token: 'good-token-123', accountId: 'acc-uah', from: '2026-12-01', to: '2026-12-31', currency: 'UAH',
    });
    expect(rows.map((r) => r.externalId)).toEqual(['mono:m1', 'mono:m2', 'mono:m3']);
    const csv = await client.statements.parseCsv('Дата;Опис;Сума\n01.12.2026;АТБ;-120,50\n', 'UAH');
    expect(csv[0].amount).toBe(-12050);
  });

  it('помилки сервісу інтеграцій доходять до користувача без змін', async () => {
    await expect(client.statements.monobankAccounts('bad-token-123')).rejects.toMatchObject({ status: 400, code: 'MONOBANK_TOKEN' });
    await expect(client.statements.parseCsv('nonsense,without;columns', 'UAH')).rejects.toMatchObject({ status: 400 });
    await expect(client.statements.parseCsv('short', 'UAH')).rejects.toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });
  });

  it('рендер звіту і збереження зображення', async () => {
    const file = await client.reports.render('pdf', SAMPLE_REPORT);
    expect(file).toMatchObject({ contentType: 'application/pdf', fileName: 'fin-report-2026-11-01_2026-12-31.pdf' });
    expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');
    const url = await client.storage.upload({
      body: Buffer.from('img'), fileName: 'goal-1.webp', folder: '/users/9/goal', contentType: 'image/webp',
    });
    expect(url).toBe('https://ik.example/users/9/goal/goal-1.webp');
    expect(stored).toEqual(['/users/9/goal/goal-1.webp']);
  });

  it('чужий секрет відхиляється, а недоступний сервіс дає зрозуміле 503', async () => {
    const stranger = new IntegrationsClient(await app.getUrl(), serviceSecret({ AUTH_SECRET: 'stranger-secret-0123456789' }));
    await expect(stranger.rates.fetchRates('USD')).rejects.toMatchObject({ status: 401 });
    const down = new IntegrationsClient('http://127.0.0.1:9', secret, fetch, 2000);
    await expect(down.rates.fetchRates('USD')).rejects.toMatchObject({ status: 503, code: 'INTEGRATIONS_UNAVAILABLE' });
  });
});
