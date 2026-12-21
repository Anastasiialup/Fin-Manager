import { signServiceToken, serviceSecret, verifyServiceToken } from '../src/service-auth';

const secret = serviceSecret({ AUTH_SECRET: 'test-secret-0123456789' });

describe('токени між сервісами', () => {
  it('підписує і перевіряє токен з користувачем і без нього', async () => {
    const user = await signServiceToken({ svc: 'web', userId: 7 }, secret);
    expect(await verifyServiceToken(user, secret)).toEqual({ svc: 'web', userId: 7 });
    const service = await signServiceToken({ svc: 'core' }, secret);
    expect(await verifyServiceToken(service, secret)).toEqual({ svc: 'core', userId: undefined });
  });

  it('відхиляє чужий підпис, прострочений і пошкоджений токен', async () => {
    const other = serviceSecret({ SERVICE_SECRET: 'another-secret-0123456789' });
    const foreign = await signServiceToken({ svc: 'web', userId: 1 }, other);
    await expect(verifyServiceToken(foreign, secret)).rejects.toMatchObject({ status: 401 });
    const expired = await signServiceToken({ svc: 'web', userId: 1 }, secret, '-1s');
    await expect(verifyServiceToken(expired, secret)).rejects.toMatchObject({ status: 401 });
    await expect(verifyServiceToken('not-a-token', secret)).rejects.toMatchObject({ status: 401 });
  });

  it('SERVICE_SECRET має пріоритет, а короткий секрет не приймається', () => {
    expect(serviceSecret({ SERVICE_SECRET: 's'.repeat(20), AUTH_SECRET: 'a'.repeat(20) })).toEqual(new TextEncoder().encode('s'.repeat(20)));
    expect(() => serviceSecret({ AUTH_SECRET: 'short' })).toThrow(/SERVICE_SECRET/);
    expect(() => serviceSecret({})).toThrow();
  });
});
