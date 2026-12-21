import {
  average, budgetStatus, detectAnomalies, fillSeries, forecastMonthExpense, goalEta, pctChange, savingsRate,
} from 'server/modules/analytics/analytics.calc';

describe('analytics.calc', () => {
  it('заповнює пропущені місяці нулями та рахує net', () => {
    const series = fillSeries(
      [{ month: '2026-01', type: 'income', total: 1000 }, { month: '2026-01', type: 'expense', total: 400 },
        { month: '2026-03', type: 'expense', total: 50 }],
      ['2026-01', '2026-02', '2026-03'],
    );
    expect(series).toEqual([
      { month: '2026-01', income: 1000, expense: 400, net: 600 },
      { month: '2026-02', income: 0, expense: 0, net: 0 },
      { month: '2026-03', income: 0, expense: 50, net: -50 },
    ]);
  });

  it('рахує відсотки та норму заощаджень', () => {
    expect(pctChange(120, 100)).toBe(20);
    expect(pctChange(100, 0)).toBeNull();
    expect(savingsRate(1000, 750)).toBe(25);
    expect(savingsRate(0, 10)).toBeNull();
    expect(average([10, 20])).toBe(15);
    expect(average([])).toBe(0);
  });

  it('прогнозує витрати: без історії — за темпом', () => {
    const f = forecastMonthExpense(1000, '2026-04-10', 0); // 30 днів
    expect(f.projected).toBe(3000);
    expect(f.method).toBe('pace');
  });

  it('прогнозує витрати: на початку місяця більше важить історія', () => {
    // 2-ге число, витрачено 1000 (темп дав би 15500), а середнє — 3000
    const f = forecastMonthExpense(1000, '2026-03-02', 3000);
    expect(f.method).toBe('blend');
    expect(f.projected).toBeGreaterThan(3000);
    expect(f.projected).toBeLessThan(5000);
    // прогноз ніколи не менший за вже витрачене
    expect(forecastMonthExpense(5000, '2026-03-30', 100).projected).toBeGreaterThanOrEqual(5000);
  });

  it('визначає статус бюджету', () => {
    expect(budgetStatus(1000, 200, '2026-04-15').status).toBe('ok');
    expect(budgetStatus(1000, 850, '2026-04-29').status).toBe('warning');
    expect(budgetStatus(1000, 600, '2026-04-10').status).toBe('warning'); // прогноз 1800 > 1000
    expect(budgetStatus(1000, 1200, '2026-04-30').status).toBe('over');
  });

  it('знаходить аномальні категорії та ігнорує дрібниці', () => {
    const anomalies = detectAnomalies(
      [
        { categoryId: 1, name: 'Кафе', color: '#000', total: 3000 },
        { categoryId: 2, name: 'Транспорт', color: '#000', total: 1100 },
        { categoryId: 3, name: 'Кава', color: '#000', total: 60 },
        { categoryId: 4, name: 'Нове', color: '#000', total: 2000 },
      ],
      new Map([[1, 1000], [2, 1000], [3, 20]]),
      10000,
    );
    expect(anomalies.map((a) => a.name)).toEqual(['Кафе']);
    expect(anomalies[0].ratio).toBe(3);
  });

  it('оцінює строк досягнення цілі', () => {
    expect(goalEta(10000, 2500, '2026-12-15')).toEqual({ months: 4, month: '2027-04' });
    expect(goalEta(0, 0, '2026-12-15')).toEqual({ months: 0, month: '2026-12' });
    expect(goalEta(1000, 0, '2026-12-15')).toBeNull();
    expect(goalEta(1e9, 1, '2026-12-15')).toBeNull();
  });
});

describe('прогноз cash flow', () => {
  it('додає регулярні платежі до базового рівня і накопичує баланс', () => {
    const { forecastCashflow } = jest.requireActual('server/modules/analytics/analytics.calc');
    const points = forecastCashflow({
      startBalance: 100000,
      baseline: { income: 50000, expense: 30000 },
      recurring: new Map([['2027-02', { income: 0, expense: 15000 }]]),
      months: ['2027-01', '2027-02', '2027-03'],
    });
    expect(points.map((p: { balance: number }) => p.balance)).toEqual([120000, 125000, 145000]);
    expect(points[1]).toMatchObject({ expense: 45000, net: 5000 });
  });
});
