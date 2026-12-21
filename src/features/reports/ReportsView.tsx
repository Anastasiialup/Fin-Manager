'use client';

import { addMonths, formatDate, monthStart, todayISO } from '@fin/shared/dates';
import { FileDown, FileSpreadsheet, FileText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Field } from 'components/ui/Field';
import { PageHeader, Panel } from 'components/ui/Panel';
import { cn } from 'lib/cn';

const SECTIONS = [
  { id: 'summary', label: 'Підсумки', hint: 'доходи, витрати, норма заощаджень' },
  { id: 'monthly', label: 'По місяцях', hint: 'таблиця з різницею' },
  { id: 'categories', label: 'Категорії', hint: 'витрати й джерела доходу' },
  { id: 'accounts', label: 'Рахунки', hint: 'поточні баланси' },
  { id: 'top', label: 'Найбільші витрати', hint: 'топ-10 за період' },
] as const;

const lastDay = (start: string) => {
  const d = new Date(`${addMonths(start, 1)}T00:00:00Z`);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
};

function presets() {
  const today = todayISO();
  const cm = monthStart(today);
  const y = Number(today.slice(0, 4));
  return [
    { id: 'month', label: 'Цей місяць', from: cm, to: lastDay(cm) },
    { id: 'prev', label: 'Минулий місяць', from: addMonths(cm, -1), to: lastDay(addMonths(cm, -1)) },
    { id: 'quarter', label: 'Останні 3 місяці', from: addMonths(cm, -2), to: lastDay(cm) },
    { id: 'year', label: `${y} рік`, from: `${y}-01-01`, to: `${y}-12-31` },
    { id: 'lastyear', label: `${y - 1} рік`, from: `${y - 1}-01-01`, to: `${y - 1}-12-31` },
  ];
}

export function ReportsView() {
  const options = useMemo(presets, []);
  const [preset, setPreset] = useState('year');
  const [from, setFrom] = useState(options[3].from);
  const [to, setTo] = useState(options[3].to);
  const [sections, setSections] = useState<string[]>(SECTIONS.map((s) => s.id));

  const choose = (id: string) => {
    setPreset(id);
    const p = options.find((o) => o.id === id);
    if (p) { setFrom(p.from); setTo(p.to); }
  };
  const href = (format: 'pdf' | 'csv') => `/api/reports?${new URLSearchParams({ format, from, to, sections: sections.join(',') })}`;
  const valid = from && to && from <= to && sections.length > 0;

  return (
    <>
      <PageHeader title="Звіти" description="Фінансовий звіт за будь-який період: PDF для друку чи подання, CSV для Excel." />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
        <Panel title="Період">
          <div className="flex flex-wrap gap-2">
            {
              [...options, { id: 'custom', label: 'Свій період', from: '', to: '' }].map((p) => (
                <button
                  key={ p.id }
                  type="button"
                  aria-pressed={ preset === p.id }
                  onClick={ () => choose(p.id) }
                  className={
                    cn(
                      'rounded-full border px-3.5 py-1.5 text-[13px] transition-colors',
                      preset === p.id ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-muted hover:border-[#c3cac1] hover:text-ink',
                    )
                  }
                >
                  { p.label }
                </button>
              ))
            }
          </div>
          <div className="mt-4 grid max-w-md grid-cols-2 gap-3">
            <Field label="З"><input type="date" className="control" value={ from } onChange={ (e) => { setFrom(e.target.value); setPreset('custom'); } } /></Field>
            <Field label="По"><input type="date" className="control" value={ to } onChange={ (e) => { setTo(e.target.value); setPreset('custom'); } } /></Field>
          </div>

          <h3 className="mt-6 mb-2 text-[15px] font-semibold">Що включити</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {
              SECTIONS.map((s) => (
                <label key={ s.id } className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 hover:bg-sunken">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-forest"
                    checked={ sections.includes(s.id) }
                    onChange={ (e) => setSections((list) => (e.target.checked ? [...list, s.id] : list.filter((x) => x !== s.id))) }
                  />
                  <span>
                    <span className="block text-sm font-medium">{ s.label }</span>
                    <span className="text-[13px] text-muted">{ s.hint }</span>
                  </span>
                </label>
              ))
            }
          </div>
        </Panel>

        <aside className="flex flex-col gap-3">
          <div className="rounded-[var(--radius-panel)] bg-forest p-5 text-white">
            <FileDown size={ 22 } className="text-[#e0b25c]" aria-hidden />
            <p className="mt-2 font-display text-lg font-medium">Завантажити звіт</p>
            <p className="mt-1 text-[13px] text-white/70">{ valid ? `${formatDate(from)} — ${formatDate(to)}` : 'Оберіть період і хоча б один розділ' }</p>
            <div className="mt-4 flex flex-col gap-2">
              <a
                href={ valid ? href('pdf') : undefined }
                aria-disabled={ !valid }
                className={ cn('inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-white font-medium text-forest', !valid && 'pointer-events-none opacity-50') }
              >
                <FileText size={ 16 } aria-hidden /> PDF
              </a>
              <a
                href={ valid ? href('csv') : undefined }
                aria-disabled={ !valid }
                className={ cn('inline-flex h-10 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-white/25 font-medium text-white hover:bg-white/10', !valid && 'pointer-events-none opacity-50') }
              >
                <FileSpreadsheet size={ 16 } aria-hidden /> CSV для Excel
              </a>
            </div>
          </div>
          <p className="px-1 text-[13px] text-muted">
            Окремі операції з фільтрами можна вивантажити на сторінці «Операції» (кнопка CSV).
          </p>
        </aside>
      </div>
    </>
  );
}
