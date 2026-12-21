import { ZodQueryPipe } from '@fin/service-kit/zod.pipe';
import { badRequest } from '@fin/shared/errors';
import { fromMinor, SUPPORTED_CURRENCIES } from '@fin/shared/money';
import type { RatesService } from '@fin/shared/rates';
import { currencySchema, positiveMoneySchema } from '@fin/shared/validation';
import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { RATES } from '../tokens';

const convertQuery = z.object({ amount: positiveMoneySchema, from: currencySchema, to: currencySchema });

@Controller('rates')
export class RatesController {
  constructor(@Inject(RATES) private readonly rates: RatesService) {}

  /** Конвертер валют для користувача (через шлюз). */
  @Get('convert')
  async convert(@Query(new ZodQueryPipe(convertQuery)) q: z.output<typeof convertQuery>) {
    const converted = await this.rates.convert(q.amount, q.from, q.to);
    const table = q.from === q.to ? null : await this.rates.getRates(q.from);
    return {
      from: q.from,
      to: q.to,
      amount: fromMinor(q.amount),
      result: fromMinor(converted.amount),
      rate: converted.rate,
      updatedAt: table?.updatedAt ?? new Date().toISOString(),
    };
  }

  @Get('currencies')
  currencies() {
    return SUPPORTED_CURRENCIES;
  }

  /** Таблиця курсів для основного сервісу. */
  @Get('table/:base')
  table(@Param('base') base: string) {
    if (!/^[A-Za-z]{3}$/.test(base)) throw badRequest('Некоректний код валюти');
    return this.rates.getRates(base);
  }
}
