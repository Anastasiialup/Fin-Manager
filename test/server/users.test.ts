import { createTestApp, type TestApp } from '../helpers/db';

let app: TestApp;
beforeAll(async () => { app = await createTestApp(); });
afterAll(() => app.close());

describe('користувачі', () => {
  it('реєструє, хешує пароль і не віддає його в профілі', async () => {
    const id = await app.services.users.register({ username: 'olena', email: 'olena@test.ua', password: 'qwerty123' });
    const { rows } = await app.pg.query<{ password: string }>('SELECT password FROM "User" WHERE id = $1', [id]);
    expect(rows[0].password).toMatch(/^\$2[aby]\$12\$/);
    const profile = await app.services.users.getProfile(id);
    expect(profile).toMatchObject({ username: 'olena', baseCurrency: 'UAH', hasPassword: true });
    expect(profile).not.toHaveProperty('password');
  });

  it('рахує «з нами з» від першої операції для акаунтів, перенесених з v1', async () => {
    const id = await app.services.users.register({ username: 'old_user', email: 'old@test.ua', password: 'qwerty123' });
    await app.services.transactions.create(id, {
      accountId: await app.accountOf(id), type: 'expense', amount: 1000, occurredOn: '2024-03-15',
    } as never);
    const profile = await app.services.users.getProfile(id);
    expect(profile.memberSince).toBe('2024-03-15');
    expect(profile.stats).toEqual({ records: 1, accounts: 2, goals: 0 });
  });

  it('відхиляє повторний email (без урахування регістру) та зайняте імʼя', async () => {
    await expect(app.services.users.register({ username: 'x', email: 'OLENA@test.ua', password: 'qwerty123' }))
      .rejects.toMatchObject({ status: 409 });
    await expect(app.services.users.register({ username: 'olena', email: 'new@test.ua', password: 'qwerty123' }))
      .rejects.toMatchObject({ status: 409 });
  });

  it('перевіряє облікові дані', async () => {
    expect(await app.services.users.verifyCredentials('olena@test.ua', 'qwerty123')).toMatchObject({ username: 'olena' });
    expect(await app.services.users.verifyCredentials('olena@test.ua', 'wrong')).toBeNull();
    expect(await app.services.users.verifyCredentials('nobody@test.ua', 'qwerty123')).toBeNull();
  });

  it('створює OAuth-користувача один раз і підбирає вільне імʼя', async () => {
    const first = await app.services.users.ensureOAuthUser({ email: 'git@hub.ua', name: 'olena' });
    expect(first.username).not.toBe('olena');
    expect(first.password).toBeNull();
    const again = await app.services.users.ensureOAuthUser({ email: 'GIT@hub.ua', name: 'інше' });
    expect(again.id).toBe(first.id);
    expect(await app.services.users.verifyCredentials('git@hub.ua', '')).toBeNull();
    expect((await app.services.categories.list(first.id)).length).toBeGreaterThan(0);
  });

  it('змінює пароль лише з правильним поточним', async () => {
    const id = await app.services.users.register({ username: 'petro', email: 'petro@test.ua', password: 'qwerty123' });
    await expect(app.services.users.changePassword(id, { currentPassword: 'bad', newPassword: 'newpass123' }))
      .rejects.toMatchObject({ status: 400 });
    await app.services.users.changePassword(id, { currentPassword: 'qwerty123', newPassword: 'newpass123' });
    expect(await app.services.users.verifyCredentials('petro@test.ua', 'newpass123')).not.toBeNull();
  });

  it('оновлює профіль і перевіряє унікальність імені', async () => {
    const id = await app.services.users.register({ username: 'ivan', email: 'ivan@test.ua', password: 'qwerty123' });
    await expect(app.services.users.updateProfile(id, { username: 'olena' })).rejects.toMatchObject({ status: 409 });
    const p = await app.services.users.updateProfile(id, { username: 'ivan2', profileImage: 'https://img.ua/a.png' });
    expect(p).toMatchObject({ username: 'ivan2', profileImage: 'https://img.ua/a.png' });
  });

  it('видаляє акаунт разом з усіма даними', async () => {
    const id = await app.services.users.register({ username: 'temp', email: 'temp@test.ua', password: 'qwerty123' });
    await app.services.transactions.create(id, {
      amount: 100, accountId: await app.accountOf(id), type: 'expense', occurredOn: '2026-12-01',
    } as never);
    await app.services.goals.create(id, { name: 'g', price: 100, currency: 'UAH' });
    await app.services.users.deleteAccount(id);
    const { rows } = await app.pg.query<{ n: number }>(
      'SELECT (SELECT count(*) FROM "FinancialRecord" WHERE "userId" = $1)::int + (SELECT count(*) FROM "Category" WHERE "userId" = $1)::int AS n', [id],
    );
    expect(rows[0].n).toBe(0);
    await expect(app.services.users.getProfile(id)).rejects.toMatchObject({ status: 404 });
  });
});
