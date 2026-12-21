import type { ISODate } from '../../../shared/dates';

/*
 * Патерн «Стратегія» (Strategy): правило обчислення наступної дати регулярного платежу.
 * Додати нову періодичність (наприклад, щокварталу) — це новий клас, без змін у сервісі.
 */

export type Frequency = 'weekly' | 'monthly' | 'yearly';

export type RecurrenceStrategy = {
  readonly label: string;
  /** Наступна дата після `from`; anchorDay — день місяця з дати початку (для щомісячних). */
  next(from: ISODate, interval: number, anchorDay: number): ISODate;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const parse = (s: ISODate) => new Date(`${s}T00:00:00Z`);
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

class WeeklyRecurrence implements RecurrenceStrategy {
  readonly label = 'щотижня';

  next(from: ISODate, interval: number): ISODate {
    const d = parse(from);
    d.setUTCDate(d.getUTCDate() + 7 * interval);
    return iso(d);
  }
}

class MonthlyRecurrence implements RecurrenceStrategy {
  readonly label = 'щомісяця';

  // 31 січня → 28/29 лютого → 31 березня: день «якоря» не губиться в коротких місяцях
  next(from: ISODate, interval: number, anchorDay: number): ISODate {
    const d = parse(from);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + interval;
    const target = new Date(Date.UTC(y, m, 1));
    const day = Math.min(anchorDay, lastDay(target.getUTCFullYear(), target.getUTCMonth()));
    target.setUTCDate(day);
    return iso(target);
  }
}

class YearlyRecurrence implements RecurrenceStrategy {
  readonly label = 'щороку';

  next(from: ISODate, interval: number, anchorDay: number): ISODate {
    return new MonthlyRecurrence().next(from, 12 * interval, anchorDay);
  }
}

export const recurrenceStrategies: Record<Frequency, RecurrenceStrategy> = {
  weekly: new WeeklyRecurrence(),
  monthly: new MonthlyRecurrence(),
  yearly: new YearlyRecurrence(),
};

/** Усі дати платежів від `start` до `until` включно (з обмеженням, щоб не зациклитись). */
export function occurrences(
  rule: { frequency: Frequency; interval: number; startOn: ISODate; nextRunOn: ISODate; endsOn: ISODate | null },
  until: ISODate,
  max = 60,
): ISODate[] {
  const strategy = recurrenceStrategies[rule.frequency];
  const anchor = Number(rule.startOn.slice(8, 10));
  const out: ISODate[] = [];
  let date = rule.nextRunOn;
  while (date <= until && (!rule.endsOn || date <= rule.endsOn) && out.length < max) {
    out.push(date);
    date = strategy.next(date, rule.interval, anchor);
  }
  return out;
}

export function nextAfter(rule: { frequency: Frequency; interval: number; startOn: ISODate }, date: ISODate): ISODate {
  return recurrenceStrategies[rule.frequency].next(date, rule.interval, Number(rule.startOn.slice(8, 10)));
}
