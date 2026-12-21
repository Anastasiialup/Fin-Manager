/*
 * Патерн «Спостерігач» (Observer) — шина доменних подій.
 *
 * Модуль, де сталася подія (наприклад, створено операцію), не знає, хто на неї реагує.
 * Підписники реєструються в композиційному корені (src/server/services.ts):
 * так заокруглення в скарбничку додається без жодної зміни в сервісі операцій.
 * Помилка підписника не зриває основну дію — вона логується.
 */

import type { Minor } from '../../shared/money';

export type DomainEvents = {
  'transaction.created': {
    userId: number;
    recordId: number;
    accountId: number;
    type: 'income' | 'expense';
    amount: Minor;
    currency: string;
    occurredOn: string;
    source: string;
  };
};

export type EventName = keyof DomainEvents;
type Handler<E extends EventName> = (payload: DomainEvents[E]) => Promise<void> | void;

export class EventBus {
  private readonly handlers = new Map<EventName, Handler<never>[]>();

  constructor(private readonly onError: (event: EventName, err: unknown) => void = (event, err) => {
    // eslint-disable-next-line no-console
    console.error(`[events] subscriber of ${event} failed`, err);
  }) {}

  on<E extends EventName>(event: E, handler: Handler<E>): () => void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler as Handler<never>);
    this.handlers.set(event, list);
    return () => {
      this.handlers.set(event, (this.handlers.get(event) ?? []).filter((h) => h !== handler));
    };
  }

  async emit<E extends EventName>(event: E, payload: DomainEvents[E]): Promise<void> {
    for (const handler of this.handlers.get(event) ?? []) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await (handler as Handler<E>)(payload);
      } catch (err) {
        this.onError(event, err);
      }
    }
  }
}
