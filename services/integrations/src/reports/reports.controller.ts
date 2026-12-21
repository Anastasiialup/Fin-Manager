import type { Report } from '@fin/shared/contracts';
import {
  Body, Controller, Header, HttpCode, Param, Post, Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { exporterFor } from './exporters';

/*
 * Рендер звітів: основний сервіс збирає дані (Builder), а тут вони перетворюються на файл
 * потрібного формату (Strategy). Шрифти з кирилицею для PDF лежать лише в цьому сервісі.
 */
@Controller('reports')
export class ReportsController {
  @Post('render/:format')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async render(@Param('format') format: string, @Body() report: Report, @Res() res: Response) {
    const exporter = exporterFor(format);
    const file = await exporter.export(report);
    res
      .setHeader('Content-Type', file.contentType)
      .setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.fileName)}"`)
      .send(file.body);
  }
}
