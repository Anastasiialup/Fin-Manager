import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, Lightbulb, Sparkles, Target, Wallet,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CategoryTag, Money, Progress } from 'components/ui/Money';
import { EmptyState, PageHeader, Panel } from 'components/ui/Panel';
import { AccountMiniList } from 'features/dashboard/AccountMiniList';
import { CashflowChart, CategoryDonut, ForecastChart } from 'features/dashboard/charts';
import { MonthRuler } from 'features/dashboard/MonthRuler';
import { AddTransactionButton } from 'features/transactions/AddTransactionButton';
import { currentUserId } from 'lib/auth';
import { cn } from 'lib/cn';
import { getServices } from 'server/container';
import type { Insight } from 'server/modules/analytics/analytics.calc';
import { formatDate, monthLabel, todayISO } from 'shared/dates';
import { formatMoney } from 'shared/money';

export const metadata: Metadata = { title: 'Огляд' };

function Delta({ value, invert }: { value: number | null; invert?: boolean }) {
  if (value === null) return null;
  const good = invert ? value <= 0 : value >= 0;
  const Icon = value >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={ cn('inline-flex items-center gap-0.5 text-[12px] font-medium', good ? 'text-[#a9dcbd]' : 'text-[#f2c7c9]') }>
      <Icon size={ 14 } aria-hidden />
      { Math.abs(value).toString().replace('.', ',') }%
      <span className="sr-only">{ value >= 0 ? 'більше' : 'менше' }, ніж минулого місяця</span>
    </span>
  );
}

const insightIcon = {
  positive: <Sparkles size={ 16 } className="text-income" aria-hidden />,
  warning: <AlertTriangle size={ 16 } className="text-ochre" aria-hidden />,
  neutral: <Lightbulb size={ 16 } className="text-muted" aria-hidden />,
};

function InsightItem({ insight }: { insight: Insight }) {
  return (
    <li className="flex gap-3 py-3 first:pt-0 last:pb-0">
      <span className="mt-0.5">{ insightIcon[insight.tone] }</span>
      <div>
        <p className="text-[14px] font-medium">{ insight.title }</p>
        <p className="text-[13px] text-muted">{ insight.text }</p>
      </div>
    </li>
  );
}

export default async function DashboardPage() {
  const userId = (await currentUserId())!;
  const d = await getServices().analytics.dashboard(userId, todayISO());
  const cur = d.baseCurrency;
  const hasData = d.series.some((p) => p.income || p.expense);
  const breakdownTotal = d.breakdown.reduce((a, c) => a + c.total, 0);
  const topCategories = d.breakdown.slice(0, 6);

  return (
    <>
      <PageHeader
        title={ monthLabel(d.month, 'full') }
        description="Як рухаються ваші гроші цього місяця"
        actions={ <AddTransactionButton currency={ cur } /> }
      />

      {
        !hasData ? (
          <Panel>
            <EmptyState
              icon={ <Wallet size={ 22 } /> }
              title="Тут зʼявиться картина ваших фінансів"
              text="Додайте перший дохід чи витрату. Категорії вже створені — їх можна змінити в розділі «Категорії»."
              action={ <AddTransactionButton currency={ cur } /> }
            />
          </Panel>
        ) : (
          <div className="flex flex-col gap-5">
            { /* головний блок: результат місяця і лінійка витрат */ }
            <section className="grid gap-6 overflow-hidden rounded-[var(--radius-panel)] bg-forest p-6 text-white lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:p-7">
              <div className="flex flex-col justify-between gap-5">
                <div>
                  <p className="text-[13px] text-white/65">Залишається цього місяця</p>
                  <p className="num mt-1 font-display text-[2.6rem] leading-none font-medium tracking-tight sm:text-[3.2rem]">
                    { formatMoney(d.current.net, cur, { compact: true }) }
                  </p>
                </div>
                <dl className="grid grid-cols-2 gap-4">
                  <div>
                    <dt className="text-[13px] text-white/65">Доходи</dt>
                    <dd className="num text-[17px] font-medium">{ formatMoney(d.current.income, cur, { compact: true }) }</dd>
                    <dd><Delta value={ d.changes.income } /></dd>
                  </div>
                  <div>
                    <dt className="text-[13px] text-white/65">Витрати</dt>
                    <dd className="num text-[17px] font-medium">{ formatMoney(d.current.expense, cur, { compact: true }) }</dd>
                    <dd><Delta value={ d.changes.expense } invert /></dd>
                  </div>
                </dl>
              </div>
              <div className="flex flex-col justify-end gap-4 border-white/10 lg:border-l lg:pl-7">
                <MonthRuler
                  spent={ d.current.expense }
                  projected={ d.forecast.projected }
                  average={ d.forecast.historyAvg }
                  daysElapsed={ d.forecast.daysElapsed }
                  daysTotal={ d.forecast.daysTotal }
                  currency={ cur }
                />
                <dl className="flex flex-wrap gap-x-8 gap-y-2 border-t border-white/10 pt-4 text-[13px]">
                  <div className="flex gap-2"><dt className="text-white/60">На всіх рахунках</dt><dd className="num font-medium">{ formatMoney(d.balance, cur) }</dd></div>
                  {
                    d.available !== d.balance && (
                      <div className="flex gap-2"><dt className="text-white/60">Доступно</dt><dd className="num font-medium">{ formatMoney(d.available, cur) }</dd></div>
                    )
                  }
                  <div className="flex gap-2"><dt className="text-white/60">Відкладено</dt><dd className="num font-medium">{ formatMoney(d.savingsTotal, cur) }</dd></div>
                  {
                    d.current.savingsRate !== null && (
                      <div className="flex gap-2"><dt className="text-white/60">Норма заощаджень</dt><dd className="num font-medium">{ d.current.savingsRate.toString().replace('.', ',') }%</dd></div>
                    )
                  }
                </dl>
              </div>
            </section>

            <div className="grid gap-5 lg:grid-cols-3">
              <Panel
                className="lg:col-span-2"
                title="Рух коштів за рік"
                description="Доходи, витрати і різниця між ними"
                actions={ <Link href="/analytics" className="text-[13px] font-medium text-forest hover:underline">Докладніше</Link> }
              >
                <CashflowChart data={ d.series } currency={ cur } />
                <div className="mt-2 flex gap-5 text-[12px] text-muted">
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-income" /> Доходи</span>
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#c98a8d]" /> Витрати</span>
                  <span className="flex items-center gap-1.5"><span className="h-px w-4 border-t border-dashed border-ink" /> Різниця</span>
                </div>
              </Panel>

              <Panel title="Що варто знати" description="Підказки на основі ваших даних">
                {
                  d.insights.length
                    ? <ul className="divide-y divide-line-soft">{ d.insights.map((i) => <InsightItem key={ i.title } insight={ i } />) }</ul>
                    : <p className="text-sm text-muted">Підказки зʼявляться, коли накопичиться трохи більше операцій.</p>
                }
              </Panel>
            </div>

            <div className="grid gap-5 lg:grid-cols-3">
              <Panel
                className="lg:col-span-2"
                title="Прогноз на пів року"
                description="Середні доходи й витрати плюс заплановані регулярні платежі"
                actions={ <Link href="/recurring" className="text-[13px] font-medium text-forest hover:underline">Регулярні платежі</Link> }
              >
                <ForecastChart data={ d.cashflow } currency={ cur } />
                <div className="mt-2 flex flex-wrap gap-5 text-[12px] text-muted">
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-income/55" /> Очікувані доходи</span>
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-expense/70" /> Очікувані витрати</span>
                  <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-ochre" /> Баланс</span>
                </div>
                <p className="mt-2 text-[13px] text-muted">
                  За такого темпу через { d.cashflow.length } міс. на рахунках буде близько{ ' ' }
                  <span className="num font-medium text-ink">{ formatMoney(d.cashflow[d.cashflow.length - 1]?.balance ?? d.balance, cur, { compact: true }) }</span>.
                </p>
              </Panel>
              <Panel
                title="Рахунки"
                actions={ <Link href="/accounts" className="text-[13px] font-medium text-forest hover:underline">Усі</Link> }
                flush
              >
                <AccountMiniList accounts={ d.accounts } />
              </Panel>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Куди йдуть гроші" description={ `Витрати за ${monthLabel(d.month, 'full').toLowerCase()}` }>
                {
                  topCategories.length ? (
                    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
                      <CategoryDonut data={ d.breakdown } currency={ cur } total={ breakdownTotal } />
                      <ul className="w-full min-w-0 flex-1 space-y-2.5 text-[14px]">
                        {
                          topCategories.map((c) => (
                            <li key={ c.name } className="flex items-center gap-3">
                              <span className="min-w-0 flex-1"><CategoryTag name={ c.name } color={ c.color } /></span>
                              <span className="num text-muted">{ Math.round((c.total / breakdownTotal) * 100) }%</span>
                              <Money value={ c.total } currency={ cur } compact className="min-w-[4.5rem] text-right" />
                            </li>
                          ))
                        }
                      </ul>
                    </div>
                  ) : <p className="text-sm text-muted">Цього місяця витрат ще не було.</p>
                }
              </Panel>

              <Panel
                title="Бюджети"
                description="Ліміти на місяць"
                actions={ <Link href="/budgets" className="text-[13px] font-medium text-forest hover:underline">Налаштувати</Link> }
              >
                {
                  d.budgets.length ? (
                    <ul className="space-y-4">
                      {
                        d.budgets.map((b) => (
                          <li key={ b.id }>
                            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[14px]">
                              <CategoryTag name={ b.categoryName } color={ b.categoryColor } />
                              <span className="num text-muted">
                                <span className={ cn(b.status === 'over' && 'font-medium text-expense') }>{ formatMoney(b.spent, cur, { compact: true }) }</span>
                                { ' з ' }{ formatMoney(b.limit, cur, { compact: true }) }
                              </span>
                            </div>
                            <Progress
                              value={ b.pct }
                              tone={ b.status === 'over' ? 'expense' : b.status === 'warning' ? 'ochre' : 'forest' }
                              label={ `Бюджет ${b.categoryName}` }
                            />
                          </li>
                        ))
                      }
                    </ul>
                  ) : (
                    <EmptyState
                      title="Бюджетів поки немає"
                      text="Задайте місячний ліміт для категорії — і тут буде видно, скільки ще можна витратити."
                      action={ <Link href="/budgets" className="text-sm font-medium text-forest hover:underline">Створити бюджет</Link> }
                    />
                  )
                }
              </Panel>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <Panel
                title="Останні операції"
                actions={ <Link href="/transactions" className="text-[13px] font-medium text-forest hover:underline">Усі операції</Link> }
                flush
              >
                <ul className="divide-y divide-line-soft">
                  {
                    d.recent.map((r) => (
                      <li key={ r.id } className="flex items-center gap-4 px-5 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px]">{ r.description || r.categoryName || (r.type === 'income' ? 'Дохід' : 'Витрата') }</p>
                          <p className="text-[12px] text-muted">
                            { formatDate(r.occurredOn) }
                            { r.categoryName && r.description ? `, ${r.categoryName}` : '' }
                          </p>
                        </div>
                        <Money value={ r.amount } currency={ r.currency } type={ r.type } className="text-[14px] font-medium" />
                      </li>
                    ))
                  }
                </ul>
              </Panel>

              <Panel
                title="Цілі"
                actions={ <Link href="/goals" className="text-[13px] font-medium text-forest hover:underline">Усі цілі</Link> }
              >
                {
                  d.goals.length ? (
                    <ul className="space-y-4">
                      {
                        d.goals.slice(0, 4).map((g) => (
                          <li key={ g.id }>
                            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[14px]">
                              <span className="truncate font-medium">{ g.name }</span>
                              <span className="num text-muted">{ Math.round(g.progress * 100) }%</span>
                            </div>
                            <Progress value={ g.progress } tone="ochre" label={ `Прогрес цілі ${g.name}` } />
                            <p className="mt-1 text-[12px] text-muted">
                              <Money value={ g.saved } currency={ g.currency } compact />{ ' з ' }<Money value={ g.price } currency={ g.currency } compact />
                              { g.eta && g.eta.months > 0 && `, орієнтовно ${monthLabel(g.eta.month, 'full').toLowerCase()}` }
                            </p>
                          </li>
                        ))
                      }
                    </ul>
                  ) : (
                    <EmptyState
                      icon={ <Target size={ 20 } /> }
                      title="Немає активних цілей"
                      action={ <Link href="/goals" className="text-sm font-medium text-forest hover:underline">Поставити ціль</Link> }
                    />
                  )
                }
              </Panel>
            </div>
          </div>
        )
      }
    </>
  );
}
