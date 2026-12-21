import { Gauge, LineChart, Target } from 'lucide-react';
import Link from 'next/link';
import { Logo } from 'components/layout/Logo';
import { MonthRuler } from 'features/dashboard/MonthRuler';

const FEATURES = [
  {
    icon: LineChart,
    title: 'Прогноз витрат',
    text: 'Уже в середині місяця видно, скільки ви витратите до його кінця, порівняно з вашим звичним рівнем.',
  },
  {
    icon: Gauge,
    title: 'Бюджети за категоріями',
    text: 'Ліміт на кафе чи таксі і попередження ще до того, як його перевищено.',
  },
  {
    icon: Target,
    title: 'Цілі з датою',
    text: 'Поповнюйте ціль і бачте, в якому місяці досягнете її за нинішнього темпу заощаджень.',
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-[1180px] items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-2 text-sm">
          <Link href="/about" className="rounded-md px-3 py-2 text-muted hover:text-ink">Про проєкт</Link>
          <Link href="/login" className="rounded-md px-3 py-2 font-medium text-forest hover:bg-forest/5">Увійти</Link>
        </nav>
      </header>

      <main className="mx-auto max-w-[1180px] px-6">
        <section className="grid items-center gap-12 py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:py-20">
          <div>
            <h1 className="font-display text-[2.4rem] leading-[1.08] font-medium tracking-tight sm:text-[3.4rem]">
              Знайте, куди йдуть ваші гроші
            </h1>
            <p className="mt-5 max-w-[44ch] text-[17px] text-muted">
              Фінансовий планувальник для щоденного обліку: доходи й витрати в будь-якій валюті,
              ліміти на місяць, цілі та підказки на основі ваших власних даних.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/registration" className="inline-flex h-11 items-center rounded-[var(--radius-control)] bg-forest px-5 font-medium text-white hover:bg-forest-600">
                Створити акаунт
              </Link>
              <Link href="/login" className="inline-flex h-11 items-center rounded-[var(--radius-control)] border border-line bg-surface px-5 font-medium hover:bg-sunken">
                У мене вже є акаунт
              </Link>
            </div>
          </div>

          <figure className="rounded-[1.25rem] bg-forest p-6 text-white shadow-[0_30px_60px_-30px_rgb(22_33_27/0.6)] sm:p-8">
            <p className="text-[13px] text-white/65">Залишається цього місяця</p>
            <p className="num mt-1 font-display text-[2.6rem] leading-none font-medium tracking-tight">18 240 ₴</p>
            <div className="mt-8">
              <MonthRuler spent={ 2176000 } projected={ 3420000 } average={ 3050000 } daysElapsed={ 15 } daysTotal={ 31 } currency="UAH" />
            </div>
            <figcaption className="mt-5 border-t border-white/10 pt-4 text-[13px] text-white/70">
              Приклад огляду: за поточного темпу витрати складуть 34 200 ₴, що трохи більше за звичні 30 500 ₴.
            </figcaption>
          </figure>
        </section>

        <section aria-label="Можливості" className="grid gap-8 border-t border-line py-14 md:grid-cols-3">
          {
            FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={ title }>
                <Icon size={ 22 } className="text-forest" aria-hidden />
                <h2 className="mt-3 font-semibold">{ title }</h2>
                <p className="mt-1 text-sm text-muted">{ text }</p>
              </div>
            ))
          }
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1180px] flex-wrap justify-between gap-2 px-6 py-6 text-[13px] text-muted">
          <span>Курсовий проєкт, Житомирська політехніка, 2026</span>
          <Link href="/about" className="hover:text-ink">Про автора</Link>
        </div>
      </footer>
    </div>
  );
}
