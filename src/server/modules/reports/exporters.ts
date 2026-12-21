import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatDate, monthLabel } from '../../../shared/dates';
import { formatMoney } from '../../../shared/money';
import { badRequest } from '../../http/errors';
import type { Report } from './report';

/*
 * Патерн «Стратегія» (Strategy) для формату звіту.
 * Маршрут /api/reports обирає експортер за параметром format і не знає, як саме
 * формується файл. Новий формат (наприклад, XLSX) — це ще один клас у реєстрі.
 */

export type ExportedFile = { body: Buffer; contentType: string; fileName: string };

export type ReportExporter = {
  readonly format: string;
  export(report: Report): Promise<ExportedFile>;
};

const fileStem = (r: Report) => `fin-report-${r.period.from}_${r.period.to}`;
const periodLabel = (r: Report) => `${formatDate(r.period.from)} — ${formatDate(r.period.to)}`;
const pct = (v: number | null) => (v === null ? '—' : `${v.toString().replace('.', ',')}%`);
const TYPE_LABEL: Record<string, string> = {
  card: 'Картка', cash: 'Готівка', deposit: 'Депозит', jar: 'Скарбничка',
};

export class CsvReportExporter implements ReportExporter {
  readonly format = 'csv';

  async export(r: Report): Promise<ExportedFile> {
    const money = (m: number) => (m / 100).toFixed(2).replace('.', ',');
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines: string[] = [];
    const row = (...cells: unknown[]) => lines.push(cells.map(esc).join(';'));

    row(r.title);
    row('Період', periodLabel(r));
    row('Валюта', r.baseCurrency);
    lines.push('');
    if (r.summary) {
      row('Показник', 'Значення');
      row('Доходи', money(r.summary.income));
      row('Витрати', money(r.summary.expense));
      row('Різниця', money(r.summary.net));
      row('Норма заощаджень', pct(r.summary.savingsRate));
      row('Кількість операцій', r.summary.transactions);
      lines.push('');
    }
    if (r.monthly) {
      row('Місяць', 'Доходи', 'Витрати', 'Різниця');
      r.monthly.forEach((p) => row(monthLabel(p.month, 'full'), money(p.income), money(p.expense), money(p.net)));
      lines.push('');
    }
    if (r.expenseByCategory) {
      row('Категорія витрат', 'Сума');
      r.expenseByCategory.forEach((c) => row(c.name, money(c.total)));
      lines.push('');
    }
    if (r.incomeByCategory) {
      row('Джерело доходу', 'Сума');
      r.incomeByCategory.forEach((c) => row(c.name, money(c.total)));
      lines.push('');
    }
    if (r.accounts) {
      row('Рахунок', 'Тип', 'Валюта', 'Баланс');
      r.accounts.forEach((a) => row(a.name, TYPE_LABEL[a.type] ?? a.type, a.currency, a.balance.replace('.', ',')));
      lines.push('');
    }
    if (r.topExpenses) {
      row('Найбільші витрати', '', '', '');
      row('Дата', 'Опис', 'Категорія', 'Сума');
      r.topExpenses.forEach((t) => row(formatDate(t.occurredOn), t.description, t.category, money(t.amount)));
    }
    return {
      body: Buffer.from(`\uFEFF${lines.join('\r\n')}\r\n`, 'utf8'),
      contentType: 'text/csv; charset=utf-8',
      fileName: `${fileStem(r)}.csv`,
    };
  }
}

const C = {
  forest: [0x1d, 0x47, 0x34],
  ink: [0x16, 0x21, 0x1b],
  muted: [0x5b, 0x69, 0x60],
  line: [0xd8, 0xdd, 0xd6],
  soft: [0xf5, 0xf7, 0xf3],
  mint: [0xd6, 0xe8, 0xdc],
  white: [0xff, 0xff, 0xff],
  income: [0x22, 0x76, 0x4b],
  expense: [0xa1, 0x3a, 0x3f],
  ochre: [0xb0, 0x7a, 0x1e],
} as const;
type Rgb = readonly [number, number, number];

export class PdfReportExporter implements ReportExporter {
  readonly format = 'pdf';

  constructor(private readonly fontDir = join(process.cwd(), 'assets', 'fonts')) {}

  async export(r: Report): Promise<ExportedFile> {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    doc.setTitle(r.title);
    doc.setAuthor('Фін');
    const [regular, bold] = await Promise.all([
      readFile(join(this.fontDir, 'Onest-Regular.ttf')).then((b) => doc.embedFont(b, { subset: true })),
      readFile(join(this.fontDir, 'Onest-SemiBold.ttf')).then((b) => doc.embedFont(b, { subset: true })),
    ]);
    const color = (c: Rgb) => rgb(c[0] / 255, c[1] / 255, c[2] / 255);
    const money = (m: number) => formatMoney(m, r.baseCurrency).replace(/\u202f|\u00a0/g, ' ');

    const W = 595.28;
    const H = 841.89;
    const M = 48;
    const width = W - 2 * M;
    let page: PDFPage = doc.addPage([W, H]);
    let y = H; // координата Y у pdf-lib відраховується від низу сторінки

    const fit = (text: string, font: PDFFont, size: number, max: number) => {
      if (font.widthOfTextAtSize(text, size) <= max) return text;
      let t = text;
      while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, size) > max) t = t.slice(0, -1);
      return `${t}…`;
    };
    const text = (t: string, x: number, top: number, opts: { font?: PDFFont; size?: number; color?: Rgb; max?: number; align?: 'left' | 'right' } = {}) => {
      const font = opts.font ?? regular;
      const size = opts.size ?? 10;
      const value = opts.max ? fit(t, font, size, opts.max) : t;
      const w = font.widthOfTextAtSize(value, size);
      const dx = opts.align === 'right' && opts.max ? opts.max - w : 0;
      page.drawText(value, { x: x + dx, y: top - size, size, font, color: color(opts.color ?? C.ink) });
    };
    const ensure = (needed: number) => {
      if (y - needed < M + 20) {
        page = doc.addPage([W, H]);
        y = H - M;
      }
    };

    // шапка
    page.drawRectangle({ x: 0, y: H - 110, width: W, height: 110, color: color(C.forest) });
    text(r.title, M, H - 34, { font: bold, size: 22, color: C.white });
    text(`${periodLabel(r)}    ${r.owner}    ${r.baseCurrency}`, M, H - 68, { size: 11, color: C.mint });
    y = H - 136;

    const heading = (t: string) => {
      ensure(80);
      y -= 14;
      text(t, M, y, { font: bold, size: 13 });
      y -= 24;
    };

    const table = (cols: { label: string; width: number; align?: 'left' | 'right' }[], rows: string[][], colors?: (Rgb | null)[][]) => {
      const rowH = 20;
      const drawRow = (cells: string[], header: boolean, rowColors?: (Rgb | null)[]) => {
        let x = M;
        cells.forEach((cell, i) => {
          const col = cols[i];
          text(cell, x + 6, y - 5, {
            font: header ? bold : regular,
            size: header ? 9 : 10,
            color: header ? C.muted : (rowColors?.[i] ?? C.ink),
            max: col.width - 12,
            align: col.align,
          });
          x += col.width;
        });
      };
      ensure(rowH * 2);
      page.drawRectangle({ x: M, y: y - rowH, width, height: rowH, color: color(C.soft) });
      drawRow(cols.map((c) => c.label), true);
      y -= rowH;
      rows.forEach((cells, idx) => {
        ensure(rowH);
        drawRow(cells, false, colors?.[idx]);
        y -= rowH;
        page.drawLine({ start: { x: M, y }, end: { x: M + width, y }, thickness: 0.5, color: color(C.line) });
      });
      y -= 8;
    };

    if (r.summary) {
      const s = r.summary;
      const kpis: { label: string; value: string; c: Rgb }[] = [
        { label: 'Доходи', value: money(s.income), c: C.income },
        { label: 'Витрати', value: money(s.expense), c: C.expense },
        { label: 'Різниця', value: money(s.net), c: s.net < 0 ? C.expense : C.ink },
        { label: 'Норма заощаджень', value: pct(s.savingsRate), c: C.ochre },
      ];
      const boxW = (width - 30) / 4;
      kpis.forEach((k, i) => {
        const x = M + i * (boxW + 10);
        page.drawRectangle({ x, y: y - 58, width: boxW, height: 58, color: color(C.soft) });
        text(k.label, x + 10, y - 10, { size: 9, color: C.muted, max: boxW - 20 });
        text(k.value, x + 10, y - 28, { font: bold, size: 13, color: k.c, max: boxW - 20 });
      });
      y -= 72;
      text(`Операцій за період: ${s.transactions}`, M, y, { size: 9, color: C.muted });
      y -= 14;
    }

    if (r.monthly?.length) {
      heading('По місяцях');
      table(
        [{ label: 'Місяць', width: width * 0.34 }, { label: 'Доходи', width: width * 0.22, align: 'right' },
          { label: 'Витрати', width: width * 0.22, align: 'right' }, { label: 'Різниця', width: width * 0.22, align: 'right' }],
        r.monthly.map((p) => [monthLabel(p.month, 'full'), money(p.income), money(p.expense), money(p.net)]),
        r.monthly.map((p) => [null, C.income, null, p.net < 0 ? C.expense : null]),
      );
    }

    const categoryTable = (title: string, items: Report['expenseByCategory']) => {
      if (!items?.length) return;
      heading(title);
      const total = items.reduce((a, c) => a + c.total, 0);
      table(
        [{ label: 'Категорія', width: width * 0.56 }, { label: 'Частка', width: width * 0.16, align: 'right' },
          { label: 'Сума', width: width * 0.28, align: 'right' }],
        items.map((c) => [c.name, `${Math.round((c.total / total) * 100)}%`, money(c.total)]),
      );
    };
    categoryTable('Витрати за категоріями', r.expenseByCategory);
    categoryTable('Джерела доходу', r.incomeByCategory);

    if (r.accounts?.length) {
      heading('Рахунки');
      table(
        [{ label: 'Рахунок', width: width * 0.44 }, { label: 'Тип', width: width * 0.2 },
          { label: 'Баланс', width: width * 0.36, align: 'right' }],
        r.accounts.map((a) => [a.name, TYPE_LABEL[a.type] ?? a.type,
          formatMoney(Math.round(Number(a.balance) * 100), a.currency).replace(/\u202f|\u00a0/g, ' ')]),
      );
    }

    if (r.topExpenses?.length) {
      heading('Найбільші витрати');
      table(
        [{ label: 'Дата', width: width * 0.16 }, { label: 'Опис', width: width * 0.4 },
          { label: 'Категорія', width: width * 0.24 }, { label: 'Сума', width: width * 0.2, align: 'right' }],
        r.topExpenses.map((t) => [formatDate(t.occurredOn), t.description || '—', t.category, money(t.amount)]),
      );
    }

    const footer = `Сформовано ${new Date(r.generatedAt).toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv' })} у застосунку «Фін»`;
    doc.getPages().forEach((p, i, all) => {
      const label = `${footer}    ${i + 1} / ${all.length}`;
      const w = regular.widthOfTextAtSize(label, 8);
      p.drawText(label, { x: (W - w) / 2, y: 24, size: 8, font: regular, color: color(C.muted) });
    });

    return { body: Buffer.from(await doc.save()), contentType: 'application/pdf', fileName: `${fileStem(r)}.pdf` };
  }
}

export const reportExporters: Record<string, ReportExporter> = {
  csv: new CsvReportExporter(),
  pdf: new PdfReportExporter(),
};

export function exporterFor(format: string): ReportExporter {
  const exporter = reportExporters[format];
  if (!exporter) throw badRequest(`Невідомий формат звіту: ${format}`);
  return exporter;
}
