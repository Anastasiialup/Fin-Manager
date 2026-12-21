import { UserId } from '@fin/service-kit/auth';
import { IdPipe, ZodPipe, ZodQueryPipe } from '@fin/service-kit/zod.pipe';
import { todayISO } from '@fin/shared/dates';
import {
  Body, Controller, Delete, Get, Header, HttpCode, Inject, Param, Patch, Post, Query, Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { createAccountSchema, lockSchema, transferSchema, updateAccountSchema } from '../domain/accounts/accounts.service';
import type { Services } from '../domain/composition';
import { createTransactionSchema, listQuerySchema, updateTransactionSchema } from '../domain/transactions/transactions.service';
import { DOMAIN } from '../tokens';

/* Гроші: рахунки, скарбнички, перекази, операції. */

type In<S extends z.ZodType> = z.output<S>;
const accountsQuery = z.object({ archived: z.string().optional() });
const transfersQuery = z.object({ accountId: z.coerce.number().int().positive().optional() });

@Controller('accounts')
export class AccountsController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Get()
  list(@UserId() userId: number, @Query(new ZodQueryPipe(accountsQuery)) q: In<typeof accountsQuery>) {
    return this.s.accounts.list(userId, { includeArchived: q.archived === '1' });
  }

  @Post()
  create(@UserId() userId: number, @Body(new ZodPipe(createAccountSchema)) body: In<typeof createAccountSchema>) {
    return this.s.accounts.create(userId, body);
  }

  @Get(':id')
  async get(@UserId() userId: number, @Param('id', IdPipe) id: number) {
    const [account, transfers] = await Promise.all([
      this.s.accounts.getOwned(userId, id),
      this.s.accounts.listTransfers(userId, { accountId: id, limit: 50 }),
    ]);
    return { account, transfers };
  }

  @Patch(':id')
  update(@UserId() userId: number, @Param('id', IdPipe) id: number, @Body(new ZodPipe(updateAccountSchema)) body: In<typeof updateAccountSchema>) {
    return this.s.accounts.update(userId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@UserId() userId: number, @Param('id', IdPipe) id: number) {
    await this.s.accounts.remove(userId, id);
  }

  /** Блокування скарбнички («недоторкані кошти») і дострокове розблокування. */
  @Post(':id/lock')
  @HttpCode(200)
  lock(@UserId() userId: number, @Param('id', IdPipe) id: number, @Body(new ZodPipe(lockSchema)) body: In<typeof lockSchema>) {
    return this.s.accounts.setLock(userId, id, body);
  }
}

@Controller('transfers')
export class TransfersController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Get()
  list(@UserId() userId: number, @Query(new ZodQueryPipe(transfersQuery)) q: In<typeof transfersQuery>) {
    return this.s.accounts.listTransfers(userId, { accountId: q.accountId, limit: 100 });
  }

  @Post()
  create(@UserId() userId: number, @Body(new ZodPipe(transferSchema)) body: In<typeof transferSchema>) {
    return this.s.accounts.transfer(userId, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@UserId() userId: number, @Param('id', IdPipe) id: number) {
    await this.s.accounts.removeTransfer(userId, id);
  }
}

@Controller('transactions')
export class TransactionsController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Get()
  list(@UserId() userId: number, @Query(new ZodQueryPipe(listQuerySchema)) q: In<typeof listQuerySchema>) {
    return this.s.transactions.list(userId, q);
  }

  @Post()
  create(@UserId() userId: number, @Body(new ZodPipe(createTransactionSchema)) body: In<typeof createTransactionSchema>) {
    return this.s.transactions.create(userId, body);
  }

  /** CSV з операціями за фільтрами. Заголовки шлюз передає браузеру без змін, тож файл одразу завантажується. */
  @Get('export')
  @Header('Cache-Control', 'no-store')
  async export(
  @UserId() userId: number,
    @Query(new ZodQueryPipe(listQuerySchema)) q: In<typeof listQuerySchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const csv = await this.s.transactions.exportCsv(userId, {
      type: q.type, categoryId: q.categoryId, from: q.from, to: q.to, q: q.q,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="operations-${todayISO()}.csv"`);
    return csv;
  }

  @Get(':id')
  get(@UserId() userId: number, @Param('id', IdPipe) id: number) {
    return this.s.transactions.getOwned(userId, id);
  }

  @Patch(':id')
  update(@UserId() userId: number, @Param('id', IdPipe) id: number, @Body(new ZodPipe(updateTransactionSchema)) body: In<typeof updateTransactionSchema>) {
    return this.s.transactions.update(userId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@UserId() userId: number, @Param('id', IdPipe) id: number) {
    await this.s.transactions.remove(userId, id);
  }
}
