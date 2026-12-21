import {
  ArrowRight, BarChart3, FileDown, FileInput, PiggyBank, Repeat, Target, Wallet,
} from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Про Фін' };

/*
 * «Про Фін» - сторінка-візитка, що відкривається з логотипа.
 * Один головний рух - повільне «наближення» фото в шапці; решта елементів
 * лише плавно з'являються по черзі, щоб сторінка не була перевантажена.
 */

const FEATURES = [
  { icon: Wallet, title: 'Рахунки і перекази', text: 'Картки, готівка, депозити в різних валютах і перекази між ними.', href: '/accounts' },
  { icon: PiggyBank, title: 'Скарбнички', text: 'Відкладайте на мету, заокруглюйте покупки і блокуйте «недоторкані» кошти.', href: '/jars' },
  { icon: FileInput, title: 'Імпорт виписок', text: 'Monobank або CSV з ПриватБанку, а категорії підберуться самі.', href: '/import' },
  { icon: Repeat, title: 'Регулярні платежі', text: 'Підписки, оренда й зарплата записуються автоматично в свій день.', href: '/recurring' },
  { icon: Target, title: 'Цілі й бюджети', text: 'Ліміти на категорії та прогноз, коли ціль буде досягнута.', href: '/goals' },
  { icon: BarChart3, title: 'Аналітика і прогнози', text: 'Куди йдуть гроші і що буде з балансом через пів року.', href: '/analytics' },
];

const STEPS = [
  ['Додайте рахунки', 'картку, готівку чи депозит із початковим залишком'],
  ['Внесіть операції', 'вручну, імпортом виписки або регулярними платежами'],
  ['Дивіться на прогноз', 'огляд покаже результат місяця, бюджети й підказки'],
];

export default function AboutFinPage() {
  return (
    <div className="flex flex-col gap-10">
      <section className="relative isolate overflow-hidden rounded-[var(--radius-panel)] bg-forest text-white shadow-[0_20px_50px_-30px_rgba(16,40,28,0.7)]">
        { /* на телефоні фото стоїть над текстом, на ширшому екрані - фоном усієї шапки */ }
        <div className="relative h-56 overflow-hidden md:absolute md:inset-0 md:-z-10 md:h-auto">
          <Image
            src="/images/fin-hero.webp"
            alt="Чоловік у костюмі посеред гір, навколо літають банкноти"
            fill
            priority
            sizes="(min-width: 1024px) 1180px, 100vw"
            className="fin-hero-photo object-cover object-[62%_30%]"
          />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-forest to-transparent to-40% md:bg-gradient-to-r md:from-forest md:via-forest/60 md:to-forest/0 md:to-100%" />
        </div>

        <div className="flex max-w-[620px] flex-col justify-center gap-5 px-6 pt-2 pb-9 md:min-h-[440px] md:px-12 md:py-12">
          <p className="rise text-[13px] font-medium tracking-wide text-[#cfe3d6]" style={ { animationDelay: '0.05s' } }>
            Фінансовий планувальник
          </p>
          <h1 className="rise font-display text-[30px] leading-[1.12] font-semibold md:text-[40px]" style={ { animationDelay: '0.15s' } }>
            Гроші, які знають своє місце
          </h1>
          <p className="rise max-w-[520px] text-[16px] leading-relaxed text-white/80" style={ { animationDelay: '0.3s' } }>
            Фін рахує доходи й витрати, розкладає їх за категоріями, відкладає на ваші цілі
            і чесно показує, що буде з балансом наприкінці місяця.
          </p>
          <div className="rise flex flex-wrap gap-3 pt-1" style={ { animationDelay: '0.45s' } }>
            <Link
              href="/dashboard"
              className="group inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-[14px] font-medium text-forest transition-colors hover:bg-[#e6efe9]"
            >
              Перейти до огляду
              <ArrowRight size={ 16 } aria-hidden className="transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/import"
              className="inline-flex items-center gap-2 rounded-lg border border-white/30 px-4 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-white/10"
            >
              <FileDown size={ 16 } aria-hidden className="rotate-180" />
              Імпортувати виписку
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="fin-features">
        <h2 id="fin-features" className="mb-4 font-display text-[22px] font-semibold text-forest">Що можна робити</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {
            FEATURES.map(({ icon: Icon, title, text, href }, i) => (
              <Link
                key={ href }
                href={ href }
                className="rise group flex gap-4 rounded-[var(--radius-panel)] border border-line bg-surface p-5 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-18px_rgba(16,40,28,0.45)] focus-visible:-translate-y-0.5"
                style={ { animationDelay: `${0.55 + i * 0.07}s` } }
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-forest text-white transition-colors group-hover:bg-ochre">
                  <Icon size={ 20 } aria-hidden />
                </span>
                <span>
                  <span className="block text-[15px] font-semibold text-ink">{ title }</span>
                  <span className="mt-1 block text-[13.5px] leading-snug text-muted">{ text }</span>
                </span>
              </Link>
            ))
          }
        </div>
      </section>

      <section aria-labelledby="fin-steps" className="rise rounded-[var(--radius-panel)] border border-line bg-surface p-6 md:p-8" style={ { animationDelay: '1s' } }>
        <h2 id="fin-steps" className="mb-5 font-display text-[22px] font-semibold text-forest">Як почати</h2>
        <ol className="grid gap-6 md:grid-cols-3">
          {
            STEPS.map(([title, text], i) => (
              <li key={ title } className="flex gap-4">
                <span className="font-display text-[34px] leading-none font-semibold text-ochre">{ i + 1 }</span>
                <span>
                  <span className="block text-[15px] font-semibold text-ink">{ title }</span>
                  <span className="mt-1 block text-[13.5px] text-muted">{ text }</span>
                </span>
              </li>
            ))
          }
        </ol>
      </section>
    </div>
  );
}
