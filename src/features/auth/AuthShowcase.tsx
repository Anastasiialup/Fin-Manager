'use client';

import { useEffect, useState } from 'react';

/** Плавний підрахунок числа від 0 — один раз при відкритті сторінки. */
function CountUp({ to, duration = 1600 }: { to: number; duration?: number }) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(to);
      return undefined;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setValue(Math.round(to * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, duration]);
  return <>{ value.toLocaleString('uk-UA') }</>;
}

const TOASTS = [
  { sign: '+', amount: '42 000 ₴', title: 'Зарплата', meta: 'Monobank Black', tone: 'text-[#9fdcb8]' },
  { sign: '−', amount: '47,30 ₴', title: 'Кава й обід', meta: '+2,70 ₴ у скарбничку', tone: 'text-white' },
  { sign: '', amount: '80%', title: 'Бюджет «Кафе»', meta: 'лишилось 600 ₴', tone: 'text-[#f0c977]' },
];

/**
 * Права частина сторінок входу й реєстрації: «живий» фрагмент застосунку.
 * Одна скоординована анімація при відкритті: картка балансу, банка наповнюється, сповіщення виїжджають по черзі.
 */
export function AuthShowcase() {
  return (
    <aside className="relative hidden overflow-hidden bg-forest text-white lg:flex lg:flex-col lg:justify-between lg:p-12" aria-hidden>
      <div className="auth-pattern absolute inset-0" />
      <div className="absolute -top-40 -right-32 h-[460px] w-[460px] rounded-full bg-[#2c5e47] opacity-60 blur-3xl" />

      <div className="relative flex flex-1 items-center justify-center">
        <div className="relative w-full max-w-[420px]">
          { /* картка балансу */ }
          <div className="auth-float rounded-[22px] border border-white/15 bg-white/[0.07] p-6 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.6)] backdrop-blur-md">
            <p className="text-[13px] text-white/60">Залишається цього місяця</p>
            <p className="num mt-1 font-display text-[2.6rem] leading-none font-medium tracking-tight">
              <CountUp to={ 21508 } /> ₴
            </p>
            <div className="mt-6 h-3 overflow-hidden rounded-full bg-white/10">
              <div className="auth-bar h-full rounded-full bg-[#e0b25c]" />
            </div>
            <div className="mt-2 flex justify-between text-[12px] text-white/55">
              <span>Витрачено 20 492 ₴</span>
              <span>прогноз 30 665 ₴</span>
            </div>
          </div>

          { /* скарбничка */ }
          <div className="auth-jar absolute -bottom-16 -left-10 flex items-center gap-3 rounded-2xl border border-white/15 bg-[#163828]/90 p-3 pr-5 shadow-xl backdrop-blur">
            <svg viewBox="0 0 40 52" className="h-12 w-10">
              <defs>
                <clipPath id="showcase-jar"><path d="M8 12 Q6 12 6 16 L6 44 Q6 49 11 49 L29 49 Q34 49 34 44 L34 16 Q34 12 32 12 Z" /></clipPath>
              </defs>
              <g clipPath="url(#showcase-jar)">
                <rect className="auth-jar-fill" x="0" y="0" width="40" height="52" fill="#e0b25c" />
              </g>
              <path d="M8 12 Q6 12 6 16 L6 44 Q6 49 11 49 L29 49 Q34 49 34 44 L34 16 Q34 12 32 12 Z" fill="none" stroke="#fff" strokeOpacity="0.5" strokeWidth="1.5" />
              <rect x="10" y="5" width="20" height="7" rx="2" fill="#fff" fillOpacity="0.5" />
            </svg>
            <div>
              <p className="text-[13px] font-medium">На ноутбук</p>
              <p className="num text-[12px] text-white/60">30 000 з 55 000 ₴</p>
            </div>
          </div>

          { /* сповіщення */ }
          <ul className="absolute -right-8 bottom-[calc(100%-1.25rem)] flex w-[230px] flex-col gap-2">
            {
              TOASTS.map((t, i) => (
                <li
                  key={ t.title }
                  className="auth-toast rounded-xl border border-white/15 bg-[#163828]/90 px-3.5 py-2.5 shadow-lg backdrop-blur"
                  style={ { animationDelay: `${900 + i * 650}ms` } }
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[13px] font-medium">{ t.title }</span>
                    <span className={ `num text-[13px] font-semibold ${t.tone}` }>{ t.sign }{ t.amount }</span>
                  </div>
                  <p className="text-[11px] text-white/50">{ t.meta }</p>
                </li>
              ))
            }
          </ul>
        </div>
      </div>

      <div className="relative max-w-md">
        <p className="font-display text-[2rem] leading-[1.15] font-medium tracking-tight">Кожна гривня має своє місце.</p>
        <p className="mt-3 text-white/65">
          Рахунки й скарбнички, імпорт з Monobank і Приват24, регулярні платежі та прогноз на пів року — в одному місці.
        </p>
      </div>
    </aside>
  );
}
