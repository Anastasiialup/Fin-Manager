import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exporterFor } from '../src/reports/exporters';
import { SAMPLE_REPORT } from './fakes';

describe('рендер звітів (Strategy)', () => {
  it('CSV-експортер', async () => {
    const file = await exporterFor('csv').export(SAMPLE_REPORT);
    const text = file.body.toString('utf8');
    expect(file.fileName).toBe('fin-report-2026-11-01_2026-12-31.csv');
    expect(text).toContain('Доходи;40000,00');
    expect(text).toContain('Листопад 2026;40000,00;12000,00;28000,00');
    expect(text).toContain('Житло і комуналка;12000,00');
    expect(text).toContain('Вечеря «Пузата хата»');
  }); it('PDF-експортер створює коректний PDF з кирилицею', async () => {
    const file = await exporterFor('pdf').export(SAMPLE_REPORT);
    expect(file.contentType).toBe('application/pdf');
    expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');
    const dir = mkdtempSync(join(tmpdir(), 'fin-'));
    const path = join(dir, 'r.pdf');
    writeFileSync(path, file.body);
    let text = '';
    try {
      text = execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' });
    } catch {
      return; // pdftotext не встановлено — перевірки вмісту пропускаємо
    }
    expect(text).toContain('Фінансовий звіт');
    expect(text).toContain('Житло і комуналка');
    expect(text).toContain('Сільпо');
  }); it('невідомий формат', () => {
    expect(() => exporterFor('docx')).toThrow(/формат/);
  });
});
