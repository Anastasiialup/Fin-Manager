import { badRequest } from '@fin/shared/errors';
import { type PipeTransform } from '@nestjs/common';
import type { z, ZodType } from 'zod';

/**
 * Перевірка вхідних даних схемою Zod (ті самі схеми, що й у доменних сервісах).
 * Помилка валідації перетворюється фільтром на відповідь 422 зі списком полів.
 */
export class ZodPipe<S extends ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    return this.schema.parse(value);
  }
}

/** Query-параметри: порожні рядки вважаються відсутніми. */
export class ZodQueryPipe<S extends ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const raw: Record<string, unknown> = {};
    for (const [key, v] of Object.entries((value ?? {}) as Record<string, unknown>)) {
      if (v !== '' && v !== undefined) raw[key] = Array.isArray(v) ? v[0] : v;
    }
    return this.schema.parse(raw);
  }
}

/** Числовий id з URL. */
export class IdPipe implements PipeTransform<string, number> {
  transform(value: string): number {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw badRequest('Некоректний ідентифікатор');
    return id;
  }
}
