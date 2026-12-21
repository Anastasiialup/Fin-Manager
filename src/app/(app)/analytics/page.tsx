import type { Metadata } from 'next';
import { CategoryTag } from 'components/ui/Money';
import { EmptyState, PageHeader, Panel } from 'components/ui/Panel';
import { YearSelect } from 'features/analytics/YearSelect';
import { CashflowChart } from 'features/dashboard/charts';
import { currentUserId } from 'lib/auth';
import { cn } from 'lib/cn';
import { getServices } from 'server/container';
import { savingsRate, type CategoryTotal } from 'server/modules/analytics/analytics.calc';
import { monthLabel, todayISO } from 'shared/dates';
import { formatMoney } from 'shared/money';

export const metadata: Metadata = { title: 'Аналітика' };

function CategoryBars({ items, currency, tone }: { items: CategoryTotal[]; currency: string; tone: 'income' | 'expense' }) {
  const total = items.reduce((a, c) => a + c.total, 0);
  const max = Math.max(...items.map((c) => c.total), 1);
  if (!items.length) return <p className="text-sm text-muted">Немає даних за цей рік.</p>;
  return (
    <ul className="space-y-3">
      {
        items.map((c) => (
          <li key={ `${c.categoryId}` } className="text-[14px]">
            <div className="mb-1 flex items-baseline gap-3">
              <span className="min-w-0 flex-1"><CategoryTag name={ c.name } color={ c.color } /></span>
              <span className="num w-10 text-right text-[13px] text-muted">{ Math.round((c.total / total) * 100) }%</span>
              <span className={ cn('num w-28 text-right font-medium', tone === 'income' && 'text-income') }>{ formatMoney(c.total, currency, { compact: true }) }</span>
            </div>
            <div className="h-1.5 rounded-full bg-line-soft">
              <div className="h-full rounded-full" style={ { width: `${(c.total / max) * 100}%`, background: c.color } } />
            </div>
          </li>
        ))
      }
    </ul>
  );
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const userId = (await currentUserId())!;
  const { year: yearParam } = await searchParams;
  const parsed = Number(yearParam);
  const year = Number.isInteger(parsed) && parsed > 1990 && parsed < 2100 ? parsed : Number(todayISO().slice(0, 4));
  const r = await getServices().analytics.yearReport(userId, year);
  const cur = r.baseCurrency;
  const hasData = r.totals.income > 0 || r.totals.expense > 0;
  const activeMonths = r.series.filter((p) => p.income || p.expense);

  const kpis = [
    { label: 'Доходи', value: formatMoney(r.totals.income, cur, { compact: true }), cls: 'text-income' },
    { label: 'Витрати', value: formatMoney(r.totals.expense, cur, { compact: true }), cls: '' },
    { label: 'Залишилось', value: formatMoney(r.totals.net, cur, { compact: true }), cls: r.totals.net < 0 ? 'text-expense' : '' },
    { label: 'Норма заощаджень', value: r.totals.savingsRate === null ? '—' : `${r.totals.savingsRate.toString().replace('.', ',')}%`, cls: '' },
    { label: 'Середні витрати на місяць', value: formatMoney(r.totals.avgMonthlyExpense, cur, { compact: true }), cls: '' },
  ];

  return (
    <>
      <PageHeader
        title={ `Аналітика за ${year}` }
        description={ `Усі суми — у базовій валюті (${cur}), перераховані за курсом на момент операції.` }
        actions={ <YearSelect years={ r.availableYears } value={ year } /> }
      />

      {
        !hasData ? (
          <Panel><EmptyState title={ `За ${year} рік операцій немає` } text="Оберіть інший рік або додайте операції." /></Panel>
        ) : (
          <div className="flex flex-col gap-5">
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-panel)] border border-line bg-line md:grid-cols-5">
              {
                kpis.map((k) => (
                  <div key={ k.label } className="bg-surface px-5 py-4">
                    <dt className="text-[13px] text-muted">{ k.label }</dt>
                    <dd className={ cn('num mt-1 font-display text-xl font-medium tracking-tight', k.cls) }>{ k.value }</dd>
                  </div>
                ))
              }
            </dl>

            <Panel title="Доходи і витрати по місяцях">
              <CashflowChart data={ r.series } currency={ cur } height={ 320 } />
            </Panel>

            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Витрати за категоріями"><CategoryBars items={ r.expenseByCategory } currency={ cur } tone="expense" /></Panel>
              <Panel title="Джерела доходу"><CategoryBars items={ r.incomeByCategory } currency={ cur } tone="income" /></Panel>
            </div>

            <Panel title="Помісячна таблиця" flush>
              <div className="overflow-x-auto">
                <table className="data-table text-[14px]">
                  <thead>
                    <tr>
                      <th>Місяць</th>
                      <th className="text-right">Доходи</th>
                      <th className="text-right">Витрати</th>
                      <th className="text-right">Різниця</th>
                      <th className="text-right">Норма заощаджень</th>
                    </tr>
                  </thead>
                  <tbody>
                    {
                      activeMonths.map((p) => {
                        const rate = savingsRate(p.income, p.expense);
                        return (
                          <tr key={ p.month }>
                            <td>{ monthLabel(p.month, 'full') }</td>
                            <td className="num text-right text-income">{ formatMoney(p.income, cur) }</td>
                            <td className="num text-right">{ formatMoney(p.expense, cur) }</td>
                            <td className={ cn('num text-right font-medium', p.net < 0 && 'text-expense') }>{ formatMoney(p.net, cur) }</td>
                            <td className="num text-right text-muted">{ rate === null ? '—' : `${rate.toString().replace('.', ',')}%` }</td>
                          </tr>
                        );
                      })
                    }
                  </tbody>
                  <tfoot>
                    <tr className="font-medium">
                      <td className="border-t border-line px-4 py-3">Разом</td>
                      <td className="num border-t border-line px-4 py-3 text-right text-income">{ formatMoney(r.totals.income, cur) }</td>
                      <td className="num border-t border-line px-4 py-3 text-right">{ formatMoney(r.totals.expense, cur) }</td>
                      <td className="num border-t border-line px-4 py-3 text-right">{ formatMoney(r.totals.net, cur) }</td>
                      <td className="num border-t border-line px-4 py-3 text-right">{ r.totals.savingsRate === null ? '—' : `${r.totals.savingsRate.toString().replace('.', ',')}%` }</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Panel>
          </div>
        )
      }
    </>
  );
}
