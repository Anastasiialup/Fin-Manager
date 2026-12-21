import { convertMinor, formatMoney, fromMinor, sumMinor, toMinor } from 'shared/money';

describe('money', () => {
  it('парсить суми в копійки без похибок плаваючої коми', () => {
    expect(toMinor('0.1') + toMinor('0.2')).toBe(30);
    expect(toMinor('1234.5')).toBe(123450);
    expect(toMinor('7')).toBe(700);
    expect(toMinor('12,34')).toBe(1234);
    expect(toMinor('-5.05')).toBe(-505);
    expect(toMinor(19.99)).toBe(1999);
  });

  it('відхиляє некоректні значення', () => {
    expect(() => toMinor('abc')).toThrow();
    expect(() => toMinor('1.234')).toThrow();
    expect(() => toMinor('')).toThrow();
  });

  it('форматує мінорні одиниці назад у NUMERIC', () => {
    expect(fromMinor(123450)).toBe('1234.50');
    expect(fromMinor(5)).toBe('0.05');
    expect(fromMinor(-505)).toBe('-5.05');
  });

  it('конвертує за курсом з округленням до копійки', () => {
    expect(convertMinor(2000, 41.5)).toBe(83000);
    expect(convertMinor(100, 1 / 3)).toBe(33);
    expect(() => convertMinor(100, 0)).toThrow();
  });

  it('сумує та форматує для інтерфейсу', () => {
    expect(sumMinor([10, 20, 30])).toBe(60);
    expect(formatMoney(123450, 'UAH').replace(/\s/g, ' ')).toMatch(/1 234,50/);
    expect(formatMoney(123450, 'USD', { compact: true })).toContain('$');
  });
});
