import { createTestApp, type TestApp } from '../helpers/db';
import { isLockedNow, roundUpDiff } from 'server/modules/accounts/accounts.calc';

let app: TestApp;
let user: number;
let card: number;
let cash: number;

beforeAll(async () => {
  app = await createTestApp();
  user = await app.createUser('olha');
  const list = await app.services.accounts.list(user);
  card = list.find((a) => a.name === 'Картка')!.id;
  cash = list.find((a) => a.name === 'Готівка')!.id;
});
afterAll(() => app.close());

const spend = (accountId: number, amount: number, occurredOn = '2026-12-15') => app.services.transactions.create(user, {
  amount, accountId, type: 'expense', occurredOn,
} as never);

describe('розрахунки', () => {
  it('заокруглює витрату до кроку', () => {
    expect(roundUpDiff(4730, 10)).toBe(270); // 47,30 → 50 ₴
    expect(roundUpDiff(5000, 10)).toBe(0);
    expect(roundUpDiff(12345, 100)).toBe(7655);
    expect(roundUpDiff(-100, 10)).toBe(0);
  });

  it('визначає, чи скарбничка заблокована зараз', () => {
    expect(isLockedNow({ isLocked: true, lockedUntil: null }, '2026-12-15')).toBe(true);
    expect(isLockedNow({ isLocked: true, lockedUntil: '2027-01-01' }, '2026-12-15')).toBe(true);
    expect(isLockedNow({ isLocked: true, lockedUntil: '2026-12-01' }, '2026-12-15')).toBe(false);
    expect(isLockedNow({ isLocked: false, lockedUntil: null }, '2026-12-15')).toBe(false);
  });
});

describe('рахунки та перекази', () => {
  it('новий користувач має картку й готівку, баланс рахується з операцій', async () => {
    await app.services.accounts.update(user, card, { openingBalance: 1000000 });
    await app.services.transactions.create(user, {
      amount: 500000, accountId: card, type: 'income', occurredOn: '2026-12-01',
    } as never);
    await spend(card, 200000);
    expect((await app.services.accounts.getOwned(user, card)).balance).toBe('13000.00');
  });

  it('переказ між рахунками не впливає на доходи й витрати', async () => {
    const before = await app.services.analytics.dashboard(user, '2026-12-15');
    await app.services.accounts.transfer(user, { fromAccountId: card, toAccountId: cash, amount: 100000 });
    const after = await app.services.analytics.dashboard(user, '2026-12-15');
    expect(after.current).toEqual(before.current);
    expect((await app.services.accounts.getOwned(user, cash)).balance).toBe('1000.00');
    expect(after.balance).toBe(before.balance);
  });

  it('конвертує переказ між валютами', async () => {
    const usd = await app.services.accounts.create(user, { name: 'Долари', type: 'cash', currency: 'USD' });
    const t = await app.services.accounts.transfer(user, { fromAccountId: card, toAccountId: usd.id, amount: 415000 });
    expect(t).toMatchObject({ amount: '4150.00', amountTo: '100.00', fromCurrency: 'UAH', toCurrency: 'USD' });
  });

  it('не дозволяє видалити рахунок з операціями, але дозволяє архівувати', async () => {
    await expect(app.services.accounts.remove(user, card)).rejects.toMatchObject({ status: 409 });
    const empty = await app.services.accounts.create(user, { name: 'Тимчасовий', type: 'cash', currency: 'UAH' });
    await app.services.accounts.remove(user, empty.id);
    const archived = await app.services.accounts.create(user, { name: 'Старий', type: 'card', currency: 'UAH' });
    await app.services.accounts.update(user, archived.id, { archived: true });
    expect((await app.services.accounts.list(user)).some((a) => a.id === archived.id)).toBe(false);
    await expect(spend(archived.id, 100)).rejects.toMatchObject({ status: 400 });
  });

  it('ізолює рахунки користувачів', async () => {
    const other = await app.createUser('taras');
    await expect(app.services.accounts.getOwned(other, card)).rejects.toMatchObject({ status: 404 });
    await expect(app.services.accounts.transfer(other, {
      fromAccountId: card, toAccountId: cash, amount: 100,
    })).rejects.toMatchObject({ status: 404 });
    await expect(app.services.transactions.create(other, {
      amount: 100, accountId: card, type: 'expense', occurredOn: '2026-12-01',
    } as never)).rejects.toMatchObject({ status: 404 });
  });
});

describe('скарбничка', () => {
  let jar: number;

  it('заокруглює витрати з картки у скарбничку (Observer)', async () => {
    jar = (await app.services.accounts.create(user, {
      name: 'На відпустку', type: 'jar', currency: 'UAH', targetAmount: 1000000, roundUpSourceId: card, roundUpStep: 10,
    })).id;
    const later = '2027-01-05'; // заокруглюються лише операції після створення скарбнички
    await spend(card, 4730, later); // 47,30 → +2,70 у скарбничку
    await spend(card, 10000, later); // рівно 100 → нічого
    await spend(cash, 4730, later); // інший рахунок → нічого
    await spend(card, 4730, '2020-01-01'); // стара операція (імпорт історії) → нічого
    const j = await app.services.accounts.getOwned(user, jar);
    expect(j.balance).toBe('2.70');
    const transfers = await app.services.accounts.listTransfers(user, { accountId: jar });
    expect(transfers).toHaveLength(1);
    expect(transfers[0]).toMatchObject({ kind: 'roundup', amount: '2.70' });
  });

  it('перевіряє налаштування заокруглення', async () => {
    const usd = await app.services.accounts.create(user, { name: 'USD картка', type: 'card', currency: 'USD' });
    await expect(app.services.accounts.create(user, {
      name: 'x', type: 'jar', currency: 'UAH', roundUpSourceId: usd.id,
    })).rejects.toMatchObject({ status: 400 });
    await expect(app.services.accounts.update(user, jar, { roundUpSourceId: jar })).rejects.toMatchObject({ status: 400 });
  });

  it('заблокована скарбничка: недоторкані кошти', async () => {
    await app.services.accounts.transfer(user, { fromAccountId: card, toAccountId: jar, amount: 200000 });
    await app.services.accounts.setLock(user, jar, { locked: true, lockedUntil: '2027-06-01' });

    await expect(app.services.accounts.transfer(user, { fromAccountId: jar, toAccountId: card, amount: 100 }))
      .rejects.toMatchObject({ status: 423, code: 'JAR_LOCKED' });
    await expect(spend(jar, 100)).rejects.toMatchObject({ status: 423 });
    // поповнювати можна
    await app.services.accounts.transfer(user, { fromAccountId: card, toAccountId: jar, amount: 100 });

    const d = await app.services.analytics.dashboard(user, '2026-12-15');
    const jarBalance = 270 + 200000 + 100;
    expect(d.balance - d.available).toBe(jarBalance);
    expect(d.savingsTotal).toBe(jarBalance);

    // дострокове розблокування — лише з підтвердженням
    await expect(app.services.accounts.setLock(user, jar, { locked: false })).rejects.toMatchObject({ code: 'EARLY_UNLOCK' });
    const unlocked = await app.services.accounts.setLock(user, jar, { locked: false, confirmEarlyUnlock: true });
    expect(unlocked.lockedNow).toBe(false);
  });

  it('після дати розблокування скарбничка відкривається сама', async () => {
    await app.services.accounts.setLock(user, jar, { locked: true, lockedUntil: '2026-12-20' });
    expect((await app.services.accounts.getOwned(user, jar)).lockedNow).toBe(true);
    app.clock.today = '2026-12-21';
    expect((await app.services.accounts.getOwned(user, jar)).lockedNow).toBe(false);
    app.clock.today = '2026-12-15';
    await expect(app.services.accounts.setLock(user, jar, { locked: true, lockedUntil: '2026-12-01' })).rejects.toMatchObject({ status: 400 });
  });

  it('не можна зняти зі скарбнички більше, ніж у ній є', async () => {
    await app.services.accounts.setLock(user, jar, { locked: false, confirmEarlyUnlock: true });
    await expect(app.services.accounts.transfer(user, { fromAccountId: jar, toAccountId: card, amount: 99999999 }))
      .rejects.toMatchObject({ status: 400 });
  });

  it('ціль, привʼязана до скарбнички, рахує прогрес за її балансом', async () => {
    const goal = await app.services.goals.create(user, {
      name: 'Відпустка', price: 400000, currency: 'EUR', jarAccountId: jar,
    });
    expect(goal.currency).toBe('UAH'); // валюта береться зі скарбнички
    expect(goal.jarName).toBe('На відпустку');
    const savedBefore = Number(goal.saved);
    await expect(app.services.goals.contribute(user, goal.id, { amount: 1000 })).rejects.toMatchObject({ status: 400 });
    const after = await app.services.goals.contribute(user, goal.id, { amount: 300000, fromAccountId: card });
    expect(Number(after.saved)).toBeCloseTo(savedBefore + 3000);
    expect(after.status).toBe('achieved');
    const back = await app.services.goals.contribute(user, goal.id, { amount: -150000, fromAccountId: card });
    expect(back.status).toBe('not_completed');
    await expect(app.services.goals.create(user, {
      name: 'x', price: 100, currency: 'UAH', jarAccountId: card,
    })).rejects.toMatchObject({ status: 400 });
  });

  it('скасування переказу та захист заблокованої скарбнички', async () => {
    const t = await app.services.accounts.transfer(user, { fromAccountId: card, toAccountId: cash, amount: 500 });
    await app.services.accounts.removeTransfer(user, t.id);
    await expect(app.services.accounts.removeTransfer(user, t.id)).rejects.toMatchObject({ status: 404 });
    const toJar = await app.services.accounts.transfer(user, { fromAccountId: card, toAccountId: jar, amount: 500 });
    await app.services.accounts.setLock(user, jar, { locked: true });
    await expect(app.services.accounts.removeTransfer(user, toJar.id)).rejects.toMatchObject({ status: 423 });
  });
});
