import { createTestApp, type TestApp } from '../helpers/db';
import { nextAfter, occurrences, recurrenceStrategies } from 'server/modules/recurring/recurrence';

describe('стратегії періодичності', () => {
  it('щомісяця зберігає день місяця навіть після короткого місяця', () => {
    const m = recurrenceStrategies.monthly;
    expect(m.next('2026-01-31', 1, 31)).toBe('2026-02-28');
    expect(m.next('2026-02-28', 1, 31)).toBe('2026-03-31');
    expect(m.next('2024-01-31', 1, 31)).toBe('2024-02-29');
    expect(m.next('2026-11-15', 3, 15)).toBe('2027-02-15');
  });

  it('щотижня і щороку', () => {
    expect(recurrenceStrategies.weekly.next('2026-12-28', 1, 28)).toBe('2027-01-04');
    expect(recurrenceStrategies.weekly.next('2026-12-01', 2, 1)).toBe('2026-12-15');
    expect(recurrenceStrategies.yearly.next('2024-02-29', 1, 29)).toBe('2025-02-28');
  });

  it('перелічує дати до межі й до дати завершення', () => {
    const rule = {
      frequency: 'monthly' as const, interval: 1, startOn: '2026-10-05', nextRunOn: '2026-10-05', endsOn: '2026-12-31',
    };
    expect(occurrences(rule, '2027-03-01')).toEqual(['2026-10-05', '2026-11-05', '2026-12-05']);
    expect(nextAfter(rule, '2026-12-05')).toBe('2027-01-05');
  });
});

describe('регулярні платежі', () => {
  let app: TestApp;
  let user: number;
  let card: number;

  beforeAll(async () => {
    app = await createTestApp();
    user = await app.createUser('vika');
    card = await app.accountOf(user);
  });
  afterAll(() => app.close());

  it('створює пропущені платежі один раз (ідемпотентно)', async () => {
    const cats = await app.services.categories.list(user);
    const fun = cats.find((c) => c.name === 'Розваги')!.id;
    const rule = await app.services.recurring.create(user, {
      accountId: card,
      categoryId: fun,
      type: 'expense',
      amount: 29900,
      description: 'Netflix',
      frequency: 'monthly',
      interval: 1,
      startOn: '2026-10-10',
    });
    // жовтень, листопад, грудень — уже настали, тож створені одразу
    expect(rule.nextRunOn).toBe('2027-01-10');
    expect(rule.monthlyEquivalent).toBe('299.00');
    const list = await app.services.transactions.list(user, {
      page: 1, pageSize: 20, sort: 'occurredOn', order: 'desc', q: 'Netflix',
    });
    expect(list.items.map((i) => i.occurredOn)).toEqual(['2026-12-10', '2026-11-10', '2026-10-10']);
    expect(list.items[0].source).toBe('recurring');

    // повторний запуск і «гонка» двох запитів нічого не дублюють
    await Promise.all([app.services.recurring.materializeDue(user), app.services.recurring.materializeDue(user)]);
    expect((await app.services.transactions.list(user, {
      page: 1, pageSize: 20, sort: 'occurredOn', order: 'desc', q: 'Netflix',
    })).total).toBe(3);

    // настав новий місяць
    app.clock.today = '2027-01-11';
    expect(await app.services.recurring.materializeDue()).toBe(1);
    app.clock.today = '2026-12-15';
  });

  it('завершується після дати кінця і може бути призупинений', async () => {
    const rule = await app.services.recurring.create(user, {
      accountId: card,
      type: 'income',
      amount: 100000,
      description: 'Стипендія',
      frequency: 'monthly',
      interval: 1,
      startOn: '2026-11-01',
      endsOn: '2026-12-01',
    });
    expect((await app.services.recurring.getOwned(user, rule.id)).active).toBe(false);
    const sub = await app.services.recurring.create(user, {
      accountId: card, type: 'expense', amount: 9900, description: 'Spotify', frequency: 'monthly', interval: 1, startOn: '2027-01-20',
    });
    expect(sub.nextRunOn).toBe('2027-01-20');
    const paused = await app.services.recurring.update(user, sub.id, { active: false });
    expect(paused.active).toBe(false);
    await app.services.recurring.remove(user, sub.id);
    await expect(app.services.recurring.getOwned(user, sub.id)).rejects.toMatchObject({ status: 404 });
  });

  it('перевіряє тип категорії та чужі рахунки', async () => {
    const salary = (await app.services.categories.list(user)).find((c) => c.name === 'Зарплата')!.id;
    await expect(app.services.recurring.create(user, {
      accountId: card, categoryId: salary, type: 'expense', amount: 100, description: 'x', frequency: 'weekly', interval: 1, startOn: '2027-01-01',
    })).rejects.toMatchObject({ status: 400 });
    const other = await app.createUser('ivanna');
    await expect(app.services.recurring.create(other, {
      accountId: card, type: 'expense', amount: 100, description: 'x', frequency: 'weekly', interval: 1, startOn: '2027-01-01',
    })).rejects.toMatchObject({ status: 404 });
  });

  it('регулярні платежі потрапляють у прогноз cash flow', async () => {
    await app.services.recurring.create(user, {
      accountId: card, type: 'income', amount: 3000000, description: 'Зарплата', frequency: 'monthly', interval: 1, startOn: '2027-01-05',
    });
    const d = await app.services.analytics.dashboard(user, '2026-12-15');
    const jan = d.cashflow.find((p) => p.month === '2027-01')!;
    const feb = d.cashflow.find((p) => p.month === '2027-02')!;
    expect(jan.income).toBeGreaterThanOrEqual(3000000);
    // Netflix за січень уже створено як операцію, тож у прогнозі він з'являється з лютого
    expect(feb.expense).toBeGreaterThanOrEqual(29900);
  });
});
