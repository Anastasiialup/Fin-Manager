import { ZodPipe } from '@fin/service-kit/zod.pipe';
import { currencySchema, isoDateSchema } from '@fin/shared/validation';
import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { z } from 'zod';
import { MONOBANK } from '../tokens';
import { parseStatementCsv } from './csv';
import type { MonobankClient } from './monobank';

/*
 * Банківські виписки → єдиний формат StatementRow (Adapter).
 * Сервіс не має доступу до бази: він лише перетворює зовнішні формати.
 * Категоризацію, пошук дублікатів і збереження виконує основний сервіс.
 */

const tokenSchema = z.object({ token: z.string().trim().min(10, 'Вкажіть токен') });
const monobankSchema = tokenSchema.extend({
  accountId: z.string().min(1),
  from: isoDateSchema,
  to: isoDateSchema,
  currency: currencySchema,
});
const csvSchema = z.object({
  content: z.string().min(10, 'Файл порожній').max(5_000_000, 'Файл завеликий (до 5 МБ)'),
  currency: currencySchema,
});

@Controller('statements')
export class StatementsController {
  constructor(@Inject(MONOBANK) private readonly monobank: MonobankClient) {}

  @Post('monobank/accounts')
  @HttpCode(200)
  accounts(@Body(new ZodPipe(tokenSchema)) body: z.output<typeof tokenSchema>) {
    return this.monobank.accounts(body.token);
  }

  @Post('monobank')
  @HttpCode(200)
  statement(@Body(new ZodPipe(monobankSchema)) b: z.output<typeof monobankSchema>) {
    return this.monobank.statement(b.token, b.accountId, b.from, b.to, b.currency);
  }

  @Post('csv')
  @HttpCode(200)
  csv(@Body(new ZodPipe(csvSchema)) b: z.output<typeof csvSchema>) {
    return parseStatementCsv(b.content, b.currency);
  }
}
