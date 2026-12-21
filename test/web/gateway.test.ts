import { verifyServiceToken, serviceSecret } from '@fin/shared/service-auth';
import { NextRequest } from 'next/server';

/*
 * API-шлюз Next.js: маршрутизація між сервісами, підпис токенів і передача відповідей.
 * Сервіси підміняються фейковим fetch, сесія — фейковим currentUserId.
 */

const session = { userId: 42 as number | null };
jest.mock('lib/auth', () => ({ currentUserId: async () => session.userId }));

process.env.AUTH_SECRET = 'gateway-test-secret-0123456789';
process.env.CORE_URL = 'http://core.test';
process.env.INTEGRATIONS_URL = 'http://integrations.test/';

// eslint-disable-next-line import/first
import { GET, POST } from '../../src/app/api/[...path]/route';
// eslint-disable-next-line import/first
import { core, ROUTES, serviceFor, serviceUrl, ServiceError } from '../../src/lib/services';

const calls: { url: string; init: RequestInit }[] = [];
let reply: () => Response | Promise<Response> = () => Response.json({ ok: true });

beforeEach(() => {
  calls.length = 0;
  session.userId = 42;
  reply = () => Response.json({ ok: true });
  global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return reply();
  }) as typeof fetch;
});

const ctx = (...path: string[]) => ({ params: Promise.resolve({ path }) });
const tokenOf = (init: RequestInit) => String((init.headers as Record<string, string>).Authorization).replace('Bearer ', '');

describe('API-шлюз', () => {
  it('без сесії відповідає 401 і не звертається до сервісів', async () => {
    session.userId = null;
    const res = await GET(new NextRequest('http://web.test/api/accounts'), ctx('accounts'));
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('передає запит основному сервісу з підписаним токеном користувача', async () => {
    const res = await GET(new NextRequest('http://web.test/api/transactions?type=income&page=2'), ctx('transactions'));
    expect(res.status).toBe(200);
    expect(calls[0].url).toBe('http://core.test/transactions?type=income&page=2');
    const claims = await verifyServiceToken(tokenOf(calls[0].init), serviceSecret());
    expect(claims).toEqual({ svc: 'web', userId: 42 });
  });

  it('курси валют ідуть до сервісу інтеграцій', async () => {
    expect(ROUTES.rates).toBe('integrations');
    expect(serviceFor(['accounts', '1'])).toBe('core');
    await GET(new NextRequest('http://web.test/api/rates/convert?amount=1&from=USD&to=UAH'), ctx('rates', 'convert'));
    expect(calls[0].url).toBe('http://integrations.test/rates/convert?amount=1&from=USD&to=UAH');
  });

  it('передає тіло і тип вмісту, повертає статус і заголовки файлу без змін', async () => {
    reply = () => new Response('a;b', { status: 201, headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="x.csv"', 'X-Internal': 'secret' } });
    const res = await POST(new NextRequest('http://web.test/api/accounts', {
      method: 'POST', body: JSON.stringify({ name: 'Картка' }), headers: { 'Content-Type': 'application/json', Cookie: 'authjs.session-token=abc' },
    }), ctx('accounts'));
    expect(res.status).toBe(201);
    expect(await res.text()).toBe('a;b');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="x.csv"');
    expect(res.headers.get('x-internal')).toBeNull();
    const sent = calls[0].init;
    expect(sent.method).toBe('POST');
    expect(Buffer.from(sent.body as ArrayBuffer).toString()).toBe('{"name":"Картка"}');
    expect(sent.headers).toMatchObject({ 'content-type': 'application/json' });
    expect(sent.headers).not.toHaveProperty('cookie'); // сесійна cookie сервісам не передається
  });

  it('службові маршрути ззовні недоступні', async () => {
    const res = await POST(new NextRequest('http://web.test/api/internal/auth/verify', { method: 'POST', body: '{}' }), ctx('internal', 'auth', 'verify'));
    expect(res.status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it('204 без тіла, а недоступний сервіс — зрозуміле 503', async () => {
    reply = () => new Response(null, { status: 204 });
    expect((await GET(new NextRequest('http://web.test/api/goals/1'), ctx('goals', '1'))).status).toBe(204);
    reply = () => { throw new TypeError('fetch failed'); };
    const res = await GET(new NextRequest('http://web.test/api/goals'), ctx('goals'));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('SERVICE_UNAVAILABLE');
  });
});

describe('клієнт сервісів для серверних компонентів', () => {
  it('адреси сервісів беруться зі змінних середовища або за замовчуванням', () => {
    expect(serviceUrl('core', {})).toBe('http://localhost:4000');
    expect(serviceUrl('integrations', {})).toBe('http://localhost:4100');
    expect(serviceUrl('integrations')).toBe('http://integrations.test');
  });

  it('повертає JSON, а помилку сервісу перетворює на ServiceError з деталями', async () => {
    reply = () => Response.json({ username: 'anna' });
    expect(await core('/profile', { userId: 1 })).toEqual({ username: 'anna' });
    reply = () => Response.json({ error: { code: 'VALIDATION_ERROR', message: 'Дані не пройшли перевірку', details: [{ path: 'email', message: 'x' }] } }, { status: 422 });
    const err = await core('/internal/auth/register', { method: 'POST', body: {} }).catch((e) => e);
    expect(err).toBeInstanceOf(ServiceError);
    expect(err).toMatchObject({ status: 422, code: 'VALIDATION_ERROR', details: [{ path: 'email', message: 'x' }] });
    // службовий виклик — токен без користувача
    expect(await verifyServiceToken(tokenOf(calls[1].init), serviceSecret())).toEqual({ svc: 'web', userId: undefined });
  });
});
