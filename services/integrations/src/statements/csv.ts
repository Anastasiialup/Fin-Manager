import { createHash } from 'node:crypto';
import type { StatementRow } from '@fin/shared/contracts';
import { badRequest } from '@fin/shared/errors';
import { toMinor } from '@fin/shared/money';

/*
 * Розбір CSV-виписки (Приват24 та інших банків з подібним форматом).
 * Колонки шукаються за назвами, а не за позицією, тож працюють і українські, і англійські заголовки.
 */

const COLUMNS = {
  date: ['дата', 'date'],
  description: ['опис', 'деталі', 'призначення', 'description', 'details'],
  category: ['категорія', 'category'],
  amountCard: ['сума в валюті картки', 'сума у валюті картки', 'card amount'],
  currencyCard: ['валюта картки', 'card currency'],
  amount: ['сума', 'amount'],
  currency: ['валюта', 'currency'],
};

export function parseCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function detectDelimiter(header: string): string {
  const counts = [';', ',', '\t'].map((d) => [d, header.split(d).length] as const);
  return counts.sort((a, b) => b[1] - a[1])[0][0];
}

function findColumn(headers: string[], names: string[], exclude: number[] = []): number {
  const norm = headers.map((h) => h.toLowerCase().replace(/\s+/g, ' ').trim());
  for (const name of names) {
    const exact = norm.findIndex((h, i) => h === name && !exclude.includes(i));
    if (exact >= 0) return exact;
  }
  for (const name of names) {
    const partial = norm.findIndex((h, i) => h.includes(name) && !exclude.includes(i));
    if (partial >= 0) return partial;
  }
  return -1;
}

function parseDate(raw: string): string | null {
  const s = raw.trim();
  let m = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/[\s\u00a0]/g, '').replace(/[^\d,.\-+]/g, '');
  if (!cleaned) return null;
  // «1.234,56» → «1234.56»; «1,234.56» → «1234.56»; «-150,00» → «-150.00»
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  let normalized = cleaned;
  if (lastComma > lastDot) normalized = cleaned.replace(/\./g, '').replace(',', '.');
  else normalized = cleaned.replace(/,/g, '');
  const sign = normalized.startsWith('-') ? -1 : 1;
  const value = normalized.replace(/^[+-]/, '');
  const [whole, frac = ''] = value.split('.');
  try {
    return sign * toMinor(`${whole}${frac ? `.${frac.slice(0, 2)}` : ''}`);
  } catch {
    return null;
  }
}

export function parseStatementCsv(content: string, fallbackCurrency: string): StatementRow[] {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const headerIndex = lines.findIndex((l) => /дата|date/i.test(l) && /сума|amount/i.test(l));
  if (headerIndex < 0) throw badRequest('Не знайдено рядок заголовків з колонками «Дата» і «Сума»');

  const delimiter = detectDelimiter(lines[headerIndex]);
  const headers = parseCsvLine(lines[headerIndex], delimiter);
  const col = {
    date: findColumn(headers, COLUMNS.date),
    description: findColumn(headers, COLUMNS.description),
    category: findColumn(headers, COLUMNS.category),
    amount: findColumn(headers, COLUMNS.amountCard),
    currency: findColumn(headers, COLUMNS.currencyCard),
  };
  if (col.amount < 0) col.amount = findColumn(headers, COLUMNS.amount);
  if (col.currency < 0) col.currency = findColumn(headers, COLUMNS.currency, [col.amount]);
  if (col.date < 0 || col.amount < 0) throw badRequest('У файлі немає колонок дати або суми');

  const seen = new Map<string, number>();
  const rows: StatementRow[] = [];
  for (const line of lines.slice(headerIndex + 1)) {
    const cells = parseCsvLine(line, delimiter);
    const occurredOn = parseDate(cells[col.date] ?? '');
    const amount = parseAmount(cells[col.amount] ?? '');
    // eslint-disable-next-line no-continue
    if (!occurredOn || amount === null || amount === 0) continue;
    const description = (col.description >= 0 ? cells[col.description] : '') || 'Операція з виписки';
    const currency = (col.currency >= 0 && /^[A-Za-z]{3}$/.test(cells[col.currency] ?? '') ? cells[col.currency] : fallbackCurrency).toUpperCase();
    // однакові операції в один день (дві кави за 50 ₴) розрізняються порядковим номером
    const key = `${cells[col.date]}|${amount}|${description}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    rows.push({
      externalId: `csv:${createHash('sha1').update(`${key}|${n}`).digest('hex').slice(0, 24)}`,
      occurredOn,
      amount,
      currency,
      description,
      bankCategory: col.category >= 0 ? cells[col.category] : undefined,
    });
  }
  if (!rows.length) throw badRequest('У файлі не знайдено жодної операції');
  return rows;
}
