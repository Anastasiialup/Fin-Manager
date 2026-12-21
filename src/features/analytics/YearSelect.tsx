'use client';

import { useRouter } from 'next/navigation';

export function YearSelect({ years, value }: { years: number[]; value: number }) {
  const router = useRouter();
  return (
    <select
      aria-label="Рік"
      className="control w-28"
      value={ value }
      onChange={ (e) => router.push(`/analytics?year=${e.target.value}`) }
    >
      { years.map((y) => <option key={ y } value={ y }>{ y }</option>) }
    </select>
  );
}
