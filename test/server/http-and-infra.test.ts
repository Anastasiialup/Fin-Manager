import { NextRequest } from 'next/server';
import { z } from 'zod';
import { FakeRatesProvider, FakeStorage } from '../helpers/db';
import { AppError } from 'server/http/errors';
import { createAuthedHandler, created, parseBody, parseId, parseQuery } from 'server/http/handler';
import { CachedRatesProvider, ExchangeRateApiProvider, RatesService } from 'server/modules/rates/rates.service';
import { createUploadsService } from 'server/modules/uploads/uploads.service';

const ctx = (params: Record<string, string> = {}) => ({ params: Promise.resolve(params) });
const req = (url = 'http://localhost/api/x', init?: RequestInit) => new NextRequest(url, init as never);

describe('HTTP-обгортка маршрутів', () => {
  const authed = createAuthedHandler(async () => 7);
  const anonymous = createAuthedHandler(async () => null);

  it('повертає 401 без сесії й не виконує обробник', async () => {
    const fn = jest.fn();
    const res = await anonymous(fn)(req(), ctx());
    expect(res.status).toBe(401);
    expect(fn).not.toHaveBeenCalled();
  });

  it('передає userId із сесії та параметри маршруту', async () => {
    const res = await authed(async ({ userId, params }) => ({ userId, params }))(req(), ctx({ id: '5' }));
    expect(await res.json()).toEqual({ userId: 7, params: { id: '5' } });
  });

  it('повертає 201 для created() і 204 для порожньої відповіді', async () => {
    expect((await authed(async () => created({ ok: 1 }))(req(), ctx())).status).toBe(201);
    expect((await authed(async () => undefined)(req(), ctx())).status).toBe(204);
  });

  it('перетворює помилки на єдиний формат', async () => {
    const notFound = await authed(async () => { throw new AppError(404, 'NOT_FOUND', 'Немає'); })(req(), ctx());
    expect(notFound.status).toBe(404);
    expect(await notFound.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'Немає' } });

    const invalid = await authed(async () => z.object({ a: z.string() }).parse({}))(req(), ctx());
    expect(invalid.status).toBe(422);
    expect((await invalid.json()).error.details[0].path).toBe('a');

    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const crash = await authed(async () => { throw new Error('connection string with password'); })(req(), ctx());
    expect(crash.status).toBe(500);
    expect(JSON.stringify(await crash.json())).not.toContain('password');
    spy.mockRestore();
  });

  it('розбирає тіло, query та id', async () => {
    const body = await parseBody(req('http://l/x', { method: 'POST', body: '{"a":"1"}' }), z.object({ a: z.string() }));
    expect(body).toEqual({ a: '1' });
    await expect(parseBody(req('http://l/x', { method: 'POST', body: 'not json' }), z.any()))
      .rejects.toMatchObject({ status: 400 });
    expect(parseQuery(req('http://l/x?page=2&q='), z.object({ page: z.coerce.number(), q: z.string().optional() })))
      .toEqual({ page: 2 });
    expect(parseId({ id: '12' })).toBe(12);
    expect(() => parseId({ id: 'abc' })).toThrow(AppError);
    expect(() => parseId({ id: '-1' })).toThrow(AppError);
  });
});

describe('курси валют', () => {
  it('кешує відповіді провайдера', async () => {
    const provider = new FakeRatesProvider();
    let now = 0;
    const rates = new RatesService(new CachedRatesProvider(provider, 1000, () => now));
    expect(await rates.getRate('USD', 'UAH')).toBe(41.5);
    await rates.getRate('USD', 'EUR');
    expect(provider.calls).toBe(1);
    now = 2000;
    await rates.getRate('USD', 'UAH');
    expect(provider.calls).toBe(2);
    expect(await rates.getRate('UAH', 'uah')).toBe(1);
    await expect(rates.getRate('USD', 'XYZ')).rejects.toMatchObject({ status: 422 });
    expect(await rates.convert(1000, 'USD', 'UAH')).toEqual({ amount: 41500, rate: 41.5 });
  });

  it('звертається до exchangerate-api з ключем і обробляє помилки', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ result: 'success', conversion_rates: { UAH: 41 }, time_last_update_utc: 'Mon, 14 Dec 2026 00:00:01 +0000' }),
    });
    const table = await new ExchangeRateApiProvider('secret-key', fetchMock).fetchRates('USD');
    expect(fetchMock.mock.calls[0][0]).toBe('https://v6.exchangerate-api.com/v6/secret-key/latest/USD');
    expect(table.rates.UAH).toBe(41);

    const bad = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ result: 'error', 'error-type': 'invalid-key' }) });
    await expect(new ExchangeRateApiProvider('k', bad).fetchRates('USD')).rejects.toThrow(/invalid-key/);
    const down = jest.fn().mockRejectedValue(new Error('ECONNRESET'));
    await expect(new ExchangeRateApiProvider('k', down).fetchRates('USD')).rejects.toMatchObject({ status: 503 });
  });
});

describe('завантаження файлів', () => {
  const file = (type: string, size: number) => new File([new Uint8Array(size)], 'a', { type });

  it('приймає лише зображення до 5 МБ і кладе їх у папку користувача', async () => {
    const storage = new FakeStorage();
    const uploads = createUploadsService(storage);
    await expect(uploads.upload(1, 'avatar', null)).rejects.toMatchObject({ status: 400 });
    await expect(uploads.upload(1, 'avatar', file('application/pdf', 10))).rejects.toMatchObject({ status: 400 });
    await expect(uploads.upload(1, 'avatar', file('image/png', 6 * 1024 * 1024))).rejects.toMatchObject({ status: 400 });
    const { url } = await uploads.upload(3, 'goal', file('image/webp', 100));
    expect(url).toContain('/users/3/goal/');
    expect(storage.uploads[0].fileName).toMatch(/^goal-\d+\.webp$/);
  });

  it('не розкриває внутрішні помилки сховища', async () => {
    const uploads = createUploadsService({ upload: async () => { throw new Error('ImageKit private key invalid'); } });
    await expect(uploads.upload(1, 'avatar', file('image/png', 10))).rejects.toMatchObject({ status: 502, code: 'UPLOAD_FAILED' });
  });
});
