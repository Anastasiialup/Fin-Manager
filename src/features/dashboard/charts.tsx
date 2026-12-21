'use client';

import {
  Bar, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { monthLabel } from 'shared/dates';
import { formatMoney } from 'shared/money';

type Point = { month: string; income: number; expense: number; net: number };

const C = {
  income: '#22764b', expense: '#c98a8d', net: '#16211b', grid: '#e7ebe5', axis: '#8a958e',
};

function TooltipBox({ active, payload, label, currency }: {
  active?: boolean; payload?: { dataKey: string; value: number }[]; label?: string; currency: string;
}) {
  if (!active || !payload?.length || !label) return null;
  const get = (k: string) => payload.find((p) => p.dataKey === k)?.value ?? 0;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[13px] shadow-lg">
      <p className="mb-1 font-medium">{ monthLabel(label, 'full') }</p>
      <p className="num text-income">Доходи: { formatMoney(get('income'), currency) }</p>
      <p className="num text-expense">Витрати: { formatMoney(get('expense'), currency) }</p>
      <p className="num text-muted">Різниця: { formatMoney(get('net'), currency) }</p>
    </div>
  );
}

/** Рух коштів по місяцях: стовпці доходів і витрат, лінія — різниця. */
export function CashflowChart({ data, currency, height = 260 }: { data: Point[]; currency: string; height?: number }) {
  return (
    <div style={ { height } } role="img" aria-label="Графік доходів і витрат по місяцях">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={ data } margin={ { top: 8, right: 4, left: 4, bottom: 0 } } barGap={ 2 }>
          <CartesianGrid vertical={ false } stroke={ C.grid } />
          <XAxis dataKey="month" tickFormatter={ (m) => monthLabel(m) } tickLine={ false } axisLine={ false } tick={ { fill: C.axis, fontSize: 12 } } />
          <YAxis
            tickFormatter={ (v) => formatMoney(v, currency, { compact: true }).replace(/\s?[^\d\s,.-]+$/, '') }
            tickLine={ false }
            axisLine={ false }
            width={ 56 }
            tick={ { fill: C.axis, fontSize: 12 } }
          />
          <Tooltip cursor={ { fill: 'rgba(29,71,52,0.06)' } } content={ <TooltipBox currency={ currency } /> } />
          <Bar dataKey="income" fill={ C.income } radius={ [3, 3, 0, 0] } maxBarSize={ 18 } />
          <Bar dataKey="expense" fill={ C.expense } radius={ [3, 3, 0, 0] } maxBarSize={ 18 } />
          <Line dataKey="net" stroke={ C.net } strokeWidth={ 1.5 } dot={ false } type="monotone" strokeDasharray="4 3" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

type Slice = { name: string; color: string; total: number };

export function CategoryDonut({ data, currency, total }: { data: Slice[]; currency: string; total: number }) {
  return (
    <div className="relative h-[200px] w-[200px] shrink-0" role="img" aria-label="Структура витрат за категоріями">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={ data } dataKey="total" nameKey="name" innerRadius={ 62 } outerRadius={ 96 } paddingAngle={ 1.5 } stroke="none" isAnimationActive={ false }>
            { data.map((d) => <Cell key={ d.name } fill={ d.color } />) }
          </Pie>
          <Tooltip formatter={ (v: number) => formatMoney(v, currency) } />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[12px] text-muted">усього</span>
        <span className="num font-display text-[15px] font-medium">{ formatMoney(total, currency, { compact: true }) }</span>
      </div>
    </div>
  );
}
