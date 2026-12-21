import 'reflect-metadata';
import { configureService } from '@fin/service-kit/bootstrap';
import { RatesService, type RatesProvider } from '@fin/shared/rates';
import { signServiceToken, serviceSecret, type ServiceName } from '@fin/shared/service-auth';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { IntegrationsModule } from '../src/app.module';
import { MonobankClient } from '../src/statements/monobank';
import { fakeMonobankFetch, SAMPLE_REPORT } from './fakes';

const env = { AUTH_SECRET: 'integrations-test-secret-0123' };
const secret = serviceSecret(env);
const rates: RatesProvider = {
  fetchRates: async (base) => ({ base, rates: base === 'USD' ? { USD: 1, UAH: 41.5 } : { UAH: 1, USD: 1 / 41.5 }, updatedAt: '2026-12-01T00:00:00.000Z' }),
};
const uploads: { fileName: string; folder: string; size: number }[] = [];

let app: INestApplication;
const token = (svc: ServiceName, userId?: number) => signServiceToken({ svc, userId }, secret);
const auth = async (svc: ServiceName = 'core') => ({ Authorization: `Bearer ${await token(svc)}` });

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [IntegrationsModule.register({
      rates: new RatesService(rates),
      monobank: new MonobankClient(fakeMonobankFetch),
      storage: {
        upload: async ({ body, fileName, folder }) => {
          uploads.push({ fileName, folder, size: body.length });
          return `https://ik.example${folder}/${fileName}`;
        },
      },
    })],
  }).compile();
  app = configureService(moduleRef.createNestApplication({ bodyParser: false }), { callers: ['core', 'web'], requireUser: false }, env);
  await app.init();
});
afterAll(() => app.close());

describe('сервіс інтеграцій: HTTP', () => {
  it('стан сервісу доступний без токена, решта — лише з підписаним токеном', async () => {
    await request(app.getHttpServer()).get('/health').expect(200, /integrations/);
    const res = await request(app.getHttpServer()).get('/rates/currencies').expect(401);
    expect(res.body).toEqual({ error: { code: 'UNAUTHORIZED', message: 'Потрібна авторизація' } });
    await request(app.getHttpServer()).get('/rates/currencies').set('Authorization', 'Bearer forged').expect(401);
  });

  it('конвертує валюти для користувача (через шлюз) і віддає таблицю курсів основному сервісу', async () => {
    const res = await request(app.getHttpServer())
      .get('/rates/convert?amount=100&from=USD&to=UAH')
      .set('Authorization', `Bearer ${await token('web', 3)}`)
      .expect(200);
    expect(res.body).toMatchObject({ from: 'USD', to: 'UAH', amount: '100.00', result: '4150.00', rate: 41.5 });
    const table = await request(app.getHttpServer()).get('/rates/table/USD').set(await auth()).expect(200);
    expect(table.body.rates.UAH).toBe(41.5);
    await request(app.getHttpServer()).get('/rates/table/US1').set(await auth()).expect(400);
    const bad = await request(app.getHttpServer()).get('/rates/convert?amount=-1&from=USD&to=UAH').set(await auth()).expect(422);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('перетворює виписки Monobank і CSV на єдиний формат', async () => {
    const accounts = await request(app.getHttpServer())
      .post('/statements/monobank/accounts').set(await auth()).send({ token: 'good-token-123' })
      .expect(200);
    expect(accounts.body).toHaveLength(3);
    const rows = await request(app.getHttpServer()).post('/statements/monobank').set(await auth())
      .send({ token: 'good-token-123', accountId: 'acc-uah', from: '2026-12-01', to: '2026-12-31', currency: 'UAH' })
      .expect(200);
    expect(rows.body[0]).toMatchObject({ externalId: 'mono:m1', amount: -45050, mcc: 5411 });
    const denied = await request(app.getHttpServer()).post('/statements/monobank/accounts').set(await auth())
      .send({ token: 'bad-token-123' })
      .expect(400);
    expect(denied.body.error.code).toBe('MONOBANK_TOKEN');
    const csv = await request(app.getHttpServer()).post('/statements/csv').set(await auth())
      .send({ content: 'Дата;Опис;Сума\n01.12.2026;АТБ;-120,50\n', currency: 'UAH' })
      .expect(200);
    expect(csv.body[0]).toMatchObject({ occurredOn: '2026-12-01', amount: -12050, currency: 'UAH' });
  });

  it('рендерить звіт у файл потрібного формату', async () => {
    const pdf = await request(app.getHttpServer()).post('/reports/render/pdf').set(await auth()).send(SAMPLE_REPORT)
      .buffer(true)
      .parse((res, cb) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); })
      .expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toContain('fin-report-2026-11-01_2026-12-31.pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    await request(app.getHttpServer()).post('/reports/render/docx').set(await auth()).send(SAMPLE_REPORT)
      .expect(400);
  });

  it('зберігає зображення лише в папці користувача і перевіряє тип', async () => {
    const data = Buffer.from('fake-png').toString('base64');
    const res = await request(app.getHttpServer()).post('/images').set(await auth())
      .send({ data, fileName: 'avatar-1.png', folder: '/users/5/avatar', contentType: 'image/png' })
      .expect(201);
    expect(res.body.url).toBe('https://ik.example/users/5/avatar/avatar-1.png');
    expect(uploads).toEqual([{ fileName: 'avatar-1.png', folder: '/users/5/avatar', size: 8 }]);
    await request(app.getHttpServer()).post('/images').set(await auth())
      .send({ data, fileName: '../evil.png', folder: '/etc', contentType: 'image/png' })
      .expect(422);
  });

  it('некоректний JSON і невідомий маршрут — у єдиному форматі помилок', async () => {
    const bad = await request(app.getHttpServer()).post('/statements/csv').set(await auth())
      .set('Content-Type', 'application/json')
      .send('{oops')
      .expect(400);
    expect(bad.body.error.code).toBe('BAD_REQUEST');
    const missing = await request(app.getHttpServer()).get('/nope').set(await auth()).expect(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });
});
