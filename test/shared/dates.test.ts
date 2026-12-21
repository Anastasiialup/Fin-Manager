import {
  addMonths, dayOfMonth, daysInMonth, formatDate, monthKey, monthLabel, monthRange, monthStart, todayISO,
} from 'shared/dates';

describe('dates', () => {
  it('рахує межі місяців', () => {
    expect(monthStart('2026-12-15')).toBe('2026-12-01');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-31', -1)).toBe('2025-12-01');
    expect(daysInMonth('2024-02-10')).toBe(29);
    expect(daysInMonth('2026-02-10')).toBe(28);
    expect(dayOfMonth('2026-12-15')).toBe(15);
  });

  it('будує діапазон місяців', () => {
    expect(monthRange('2026-11-01', 3)).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(monthKey('2026-03-09')).toBe('2026-03');
  });

  it('форматує українською', () => {
    expect(monthLabel('2026-03')).toBe('бер');
    expect(monthLabel('2026-03', 'full')).toBe('Березень 2026');
    expect(formatDate('2026-03-09')).toBe('09.03.2026');
  });

  it('визначає «сьогодні» в часовому поясі Києва', () => {
    // 23:30 UTC 31 грудня — у Києві вже 1 січня
    expect(todayISO('Europe/Kyiv', new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
  });
});
