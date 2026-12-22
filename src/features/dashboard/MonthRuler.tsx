import { formatMoney, type Minor } from '@fin/shared/money';

type Props = {
  spent: Minor;
  projected: Minor;
  average: Minor;
  daysElapsed: number;
  daysTotal: number;
  currency: string;
};

/**
 * «Лінійка місяця»: скільки вже витрачено, куди веде поточний темп і де зазвичай
 * закінчується місяць. Головний візуальний елемент огляду.
 */
export function MonthRuler({
  spent, projected, average, daysElapsed, daysTotal, currency,
}: Props) {
  const scale = Math.max(projected, average, spent, 1) * 1.08;
  const pct = (v: Minor) => `${Math.min(100, (v / scale) * 100)}%`;
  const over = average > 0 && projected > average * 1.1;
  const money = (v: Minor) => formatMoney(v, currency, { compact: true });

  return (
    <div>
      <div className="relative h-12">
        <div className="absolute inset-x-0 top-4 h-4 rounded-full bg-white/10" />
        <div
          className="absolute top-4 h-4 rounded-full border border-dashed border-white/50"
          style={ { left: 0, width: pct(projected) } }
          aria-hidden
        />
        <div className="absolute top-4 h-4 rounded-full bg-[#e0b25c]" style={ { width: pct(spent) } } aria-hidden />
        {
          average > 0 && (
            <div className="absolute top-1 bottom-0 w-px bg-white/70" style={ { left: pct(average) } } aria-hidden>
              <span className="absolute -top-0.5 left-1.5 text-[11px] whitespace-nowrap text-white/70">зазвичай</span>
            </div>
          )
        }
      </div>
      <dl className="mt-2 grid grid-cols-3 gap-4 text-[13px]">
        <div>
          <dt className="text-white/60">Витрачено</dt>
          <dd className="num font-medium text-white">{ money(spent) }</dd>
        </div>
        <div>
          <dt className="text-white/60">Прогноз на кінець місяця</dt>
          <dd className={ `num font-medium ${over ? 'text-[#f0cd84]' : 'text-white'}` }>{ money(projected) }</dd>
        </div>
        <div>
          <dt className="text-white/60">Минуло днів</dt>
          <dd className="num font-medium text-white">{ daysElapsed } з { daysTotal }</dd>
        </div>
      </dl>
    </div>
  );
}
