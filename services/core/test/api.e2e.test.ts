import 'reflect-metadata';
import { configureService } from '@fin/service-kit/bootstrap';
import { signServiceToken, serviceSecret, type ServiceName } from '@fin/shared/service-auth';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CoreModule } from '../src/app.module';
import { RecurringScheduler } from '../src/scheduler';
import { createTestApp, type TestApp } from './helpers/db';

/*
 * Наскрізні тести HTTP-рівня основного сервісу: справжні контролери NestJS, guard токенів,
 * Zod-пайпи і фільтр помилок поверх справжньої БД PostgreSQL (PGlite).
 */

const env = { AUTH_SECRET: 'core-test-secret-0123456789' };
const secret = serviceSecret(env);

let t: TestApp;
let app: INestApplication;
let user: number;

const as = async (userId?: number, svc: ServiceName = 'web') => ({
  Authorization: `Bearer ${await signServiceToken({ svc, userId }, secret)}`,
});
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  t = await createTestApp();
  user = await t.createUser('http');
  const moduleRef = await Test.createTestingModule({ imports: [CoreModule.register(t.services, { scheduler: false })] }).compile();
  app = configureService(moduleRef.createNestApplication({ bodyParser: false }), { callers: ['web'], requireUser: true }, env);
  await app.init();
});
afterAll(async () => {
  await app.close();
  await t.close();
});

describe('основний сервіс: доступ', () => {
  it('без токена, з підробленим токеном або без користувача — 401', async () => {
    await http().get('/health').expect(200);
    await http().get('/accounts').expect(401);
    await http().get('/accounts').set('Authorization', 'Bearer x.y.z').expect(401);
    await http().get('/accounts').set(await as()).expect(401);
    // сервіс інтеграцій не може викликати основний сервіс від імені користувача
    await http().get('/accounts').set(await as(user, 'core')).expect(401);
  });

  it('користувач бачить лише свої дані: id береться з токена, а не з запиту', async () => {
    const other = await t.createUser('other');
    const [foreign] = await t.services.accounts.list(other);
    const res = await http().get(`/accounts/${foreign.id}`).set(await as(user)).expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    await http().delete(`/accounts/${foreign.id}`).set(await as(user)).expect(404);
  });
});

describe('основний сервіс: маршрути', () => {
  it('рахунки, операції, переказ і видалення з правильними статусами', async () => {
    const created = await http().post('/accounts').set(await as(user))
      .send({ name: 'Готівка', type: 'cash', currency: 'UAH', openingBalance: '500' })
      .expect(201);
    const cash = created.body.id;
    const card = await t.accountOf(user);
    await http().post('/transactions').set(await as(user))
      .send({ accountId: card, type: 'income', amount: '1000', occurredOn: '2026-12-10' })
      .expect(201);
    await http().post('/transfers').set(await as(user))
      .send({ fromAccountId: card, toAccountId: cash, amount: '200', occurredOn: '2026-12-11' })
      .expect(201);
    const list = await http().get('/accounts').set(await as(user)).expect(200);
    expect(list.body.find((a: { id: number }) => a.id === cash).balance).toBe('700.00');
    const page = await http().get('/transactions?type=income').set(await as(user)).expect(200);
    expect(page.body.items).toHaveLength(1);
    await http().delete(`/transactions/${page.body.items[0].id}`).set(await as(user)).expect(204);
  });

  it('помилки валідації — 422 зі списком полів, некоректний id — 400', async () => {
    const res = await http().post('/accounts').set(await as(user)).send({ name: '', type: 'castle' })
      .expect(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toEqual(expect.arrayContaining(['name', 'type']));
    await http().get('/goals/abc').set(await as(user)).expect(400);
  });

  it('CSV операцій і звіт PDF віддаються файлами', async () => {
    const csv = await http().get('/transactions/export').set(await as(user)).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toMatch(/operations-\d{4}-\d{2}-\d{2}\.csv/);
    const pdf = await http().get('/reports?format=pdf&from=2026-12-01&to=2026-12-31').set(await as(user)).expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    await http().get('/reports?format=doc&from=2026-12-01&to=2026-12-31').set(await as(user)).expect(422);
  });

  it('дашборд, аналітика року, профіль і регулярні платежі', async () => {
    const d = await http().get('/analytics/dashboard').set(await as(user)).expect(200);
    expect(d.body).toHaveProperty('cashflow');
    await http().get('/analytics/year?year=2026').set(await as(user)).expect(200);
    const p = await http().get('/profile').set(await as(user)).expect(200);
    expect(p.body).toMatchObject({ username: 'http', hasPassword: true });
    expect(p.body).not.toHaveProperty('password');
    const m = await http().post('/recurring/materialize').set(await as(user)).expect(200);
    expect(m.body).toEqual({ created: 0 });
  });

  it('завантаження зображення multipart передається у сховище', async () => {
    const res = await http().post('/uploads?kind=avatar').set(await as(user))
      .attach('file', Buffer.from('png-bytes'), { filename: 'me.png', contentType: 'image/png' })
      .expect(200);
    expect(res.body.url).toContain(`/users/${user}/avatar/`);
    await http().post('/uploads?kind=avatar').set(await as(user)).expect(400);
  });
});

describe('службовий вхід (лише для шлюзу)', () => {
  it('реєстрація, перевірка пароля і вхід через Google', async () => {
    const reg = await http().post('/internal/auth/register').set(await as())
      .send({ username: 'svc_user', email: 'svc@test.ua', password: 'qwerty123' })
      .expect(201);
    expect(reg.body.id).toEqual(expect.any(Number));
    const ok = await http().post('/internal/auth/verify').set(await as())
      .send({ email: 'svc@test.ua', password: 'qwerty123' })
      .expect(200);
    expect(ok.body).toEqual({ id: String(reg.body.id), email: 'svc@test.ua', username: 'svc_user' });
    await http().post('/internal/auth/verify').set(await as()).send({ email: 'svc@test.ua', password: 'wrong' })
      .expect(401);
    const weak = await http().post('/internal/auth/register').set(await as())
      .send({ username: 'x', email: 'bad', password: '1' })
      .expect(422);
    expect(weak.body.error.details.length).toBeGreaterThanOrEqual(3);
    const google = await http().post('/internal/auth/oauth').set(await as())
      .send({ email: 'g@test.ua', name: 'Gmail User', image: null })
      .expect(200);
    expect(google.body).toMatchObject({ email: 'g@test.ua' });
  });

  it('службові маршрути недоступні іншим сервісам', async () => {
    await http().post('/internal/auth/verify').set(await as(undefined, 'core')).send({ email: 'a@b.ua', password: 'x' })
      .expect(401);
  });
});

describe('планувальник регулярних платежів', () => {
  it('створює операції, дата яких настала, і повторний запуск нічого не дублює', async () => {
    const card = await t.accountOf(user);
    await t.services.recurring.create(user, {
      accountId: card, type: 'expense', amount: '99', description: 'Spotify', frequency: 'monthly', interval: 1, startOn: '2026-12-01',
    } as never);
    const scheduler = new RecurringScheduler(t.services);
    t.clock.today = '2027-01-02'; // настав наступний місяць
    try {
      expect(await scheduler.run()).toBeGreaterThan(0);
      expect(await scheduler.run()).toBe(0);
    } finally {
      t.clock.today = '2026-12-15';
    }
  });
});
