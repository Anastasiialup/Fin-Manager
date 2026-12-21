import { z } from 'zod';
import { SUPPORTED_CURRENCIES, toMinor } from './money';

/*
 * Спільні правила валідації. Використовуються і на сервері (обов'язково),
 * і у формах на клієнті (для миттєвих підказок), тож правила не розходяться.
 */

export const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((c) => (SUPPORTED_CURRENCIES as readonly string[]).includes(c), 'Непідтримувана валюта');

/** Сума у вигляді «123.45» або числа -> мінорні одиниці (ціле число). */
export const moneySchema = z
  .union([z.string(), z.number()])
  .transform((value, ctx) => {
    try {
      return toMinor(value);
    } catch {
      ctx.addIssue({ code: 'custom', message: 'Введіть суму, наприклад 1250.50' });
      return z.NEVER;
    }
  });

export const positiveMoneySchema = moneySchema.refine((m) => m > 0, 'Сума має бути більшою за нуль')
  .refine((m) => m < 1e14, 'Занадто велика сума');

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата у форматі РРРР-ММ-ДД')
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), 'Некоректна дата');

export const recordTypeSchema = z.enum(['income', 'expense']);

export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Колір у форматі #RRGGBB');

export const passwordSchema = z
  .string()
  .min(8, 'Пароль має містити щонайменше 8 символів')
  .max(128, 'Занадто довгий пароль')
  .regex(/[A-Za-zА-Яа-яІіЇїЄєҐґ]/, 'Пароль має містити літеру')
  .regex(/\d/, 'Пароль має містити цифру');

export const usernameSchema = z
  .string()
  .trim()
  .min(2, 'Щонайменше 2 символи')
  .max(50, 'Не більше 50 символів');
