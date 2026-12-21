import { UserId } from '@fin/service-kit/auth';
import { IdPipe, ZodPipe, ZodQueryPipe } from '@fin/service-kit/zod.pipe';
import { REPORT_SECTIONS, type ReportSection } from '@fin/shared/contracts';
import { todayISO } from '@fin/shared/dates';
import { isoDateSchema } from '@fin/shared/validation';
import {
  Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query, Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { createBudgetSchema, updateBudgetSchema } from '../domain/budgets/budgets.service';
import { createCategorySchema, updateCategorySchema } from '../domain/categories/categories.service';
import type { Services } from '../domain/composition';
import { contributionSchema, createGoalSchema, updateGoalSchema } from '../domain/goals/goals.service';
import { createRecurringSchema, updateRecurringSchema } from '../domain/recurring/recurring.service';
import { DOMAIN } from '../tokens';

/* Планування й аналіз: категорії, бюджети, цілі, регулярні платежі, аналітика, звіти. */

type In<S extends z.ZodType> = z.output<S>;

@Controller('categories')
export class CategoriesController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Get()
  list(@UserId() userId: number) {
    return this.s.categories.list(userId);
  }

  @Post()
  create(@UserId() userId: number, @Body(new ZodPipe(createCategorySchema)) body: In<typeof createCategorySchema>) {
    return this.s.categories.create(userId, body);
  }

  @Patch(':id')
  update(@UserId() userId: number, @Param('id', IdPipe) id: number, @Body(new ZodPipe(updateCategorySchema)) body: In<typeof updateCategorySchema>) {
    return this.s.categories.update(userId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@UserId() userId: number, @Param('id', IdPipe) id: number) {
    await this.s.categories.remove(userId, id);
  }
}

@Controller('budgets')
export class BudgetsController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Get()
  overview(@UserId() userId: number) {
    return this.s.budgets.overview(userId, todayISO());
  }

  @Post()
  create(@UserId() userId: number, @Body(new ZodPipe(createBudgetSchema)) body: In<typeof createBudgetSchema>) {
    return this.s.budgets.create(userId, body);
  }

  @Patch(':id')
  update(@UserId() userId: number, @Param('id', IdPipe) id: number, @Body(new ZodPipe(updateBudgetSchema)) body: In<typeof updateBudgetSchema>) {
    return this.s.budgets.update(userId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@UserId() userId: number, @Param('id', IdPipe) id: number) {
    await this.s.budgets.remove(userId, id);
  }
}

@Controller('goals')
export class GoalsController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Get()
  list(@UserId() userId: number) {
    return this.s.goals.list(userId);
  }

  @Post()
  create(@UserId() userId: number, @Body(new ZodPipe(createGoalSchema)) body: In<typeof createGoalSchema>) {
    return this.s.goals.create(userId, body);
  }

  @Get(':id')
  get(@UserId() userId: number, @Param('id', IdPipe) id: number) {
    return this.s.goals.getOwned(userId, id);
  }

  @Patch(':id')
  update(@UserId() userId: number, @Param('id', IdPipe) id: number, @Body(new ZodPipe(updateGoalSchema)) body: In<typeof updateGoalSchema>) {
    return this.s.goals.update(userId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@UserId() userId: number, @Param('id', IdPipe) id: number) {
    await this.s.goals.remove(userId, id);
  }

  @Get(':id/contributions')
  contributions(@UserId() userId: number, @Param('id', IdPipe) id: number) {
    return this.s.goals.listContributions(userId, id);
  }

  @Post(':id/contributions')
  contribute(@UserId() userId: number, @Param('id', IdPipe) id: number, @Body(new ZodPipe(contributionSchema)) body: In<typeof contributionSchema>) {
    return this.s.goals.contribute(userId, id, body);
  }
}

@Controller('recurring')
export class RecurringController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Get()
  list(@UserId() userId: number) {
    return this.s.recurring.list(userId);
  }

  @Post()
  create(@UserId() userId: number, @Body(new ZodPipe(createRecurringSchema)) body: In<typeof createRecurringSchema>) {
    return this.s.recurring.create(userId, body);
  }

  /** Створити операції, дата яких настала (викликається шлюзом під час відкриття застосунку). */
  @Post('materialize')
  @HttpCode(200)
  async materialize(@UserId() userId: number) {
    return { created: await this.s.recurring.materializeDue(userId) };
  }

  @Patch(':id')
  update(@UserId() userId: number, @Param('id', IdPipe) id: number, @Body(new ZodPipe(updateRecurringSchema)) body: In<typeof updateRecurringSchema>) {
    return this.s.recurring.update(userId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@UserId() userId: number, @Param('id', IdPipe) id: number) {
    await this.s.recurring.remove(userId, id);
  }
}

const yearQuery = z.object({
  year: z.coerce.number().int().min(1990).max(2100)
    .default(() => new Date().getFullYear()),
});

@Controller('analytics')
export class AnalyticsController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Get('dashboard')
  dashboard(@UserId() userId: number) {
    return this.s.analytics.dashboard(userId, todayISO());
  }

  @Get('year')
  year(@UserId() userId: number, @Query(new ZodQueryPipe(yearQuery)) q: In<typeof yearQuery>) {
    return this.s.analytics.yearReport(userId, q.year);
  }
}

const reportQuery = z.object({
  format: z.enum(['pdf', 'csv']),
  from: isoDateSchema,
  to: isoDateSchema,
  sections: z.string().optional(),
});

/**
 * Звіт: основний сервіс збирає дані (Builder), сервіс інтеграцій рендерить файл (Strategy).
 */
@Controller('reports')
export class ReportsController {
  constructor(@Inject(DOMAIN) private readonly s: Services) {}

  @Get()
  async report(@UserId() userId: number, @Query(new ZodQueryPipe(reportQuery)) q: In<typeof reportQuery>, @Res() res: Response) {
    const sections = (q.sections ? q.sections.split(',') : [...REPORT_SECTIONS])
      .filter((x): x is ReportSection => (REPORT_SECTIONS as readonly string[]).includes(x));
    const report = await this.s.reports().forPeriod(q.from, q.to).with(...sections).build(userId);
    const file = await this.s.renderer.render(q.format, report);
    res
      .setHeader('Content-Type', file.contentType)
      .setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.fileName)}"`)
      .setHeader('Cache-Control', 'no-store')
      .send(file.body);
  }
}
