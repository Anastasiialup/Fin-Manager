import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from 'components/layout/Logo';

export const metadata: Metadata = { title: 'Про проєкт' };

const CONTACTS = [
  { label: 'Email', value: 'nastalupasina1@gmail.com', href: 'mailto:nastalupasina1@gmail.com' },
  { label: 'GitHub', value: 'Anastasiialup', href: 'https://github.com/Anastasiialup' },
  { label: 'LinkedIn', value: 'anastasiialupashyna', href: 'https://www.linkedin.com/in/anastasiialupashyna/' },
  { label: 'Telegram', value: '@damn_dich', href: 'https://t.me/damn_dich' },
];

export default function AboutPage() {
  return (
    <div className="mx-auto min-h-dvh max-w-[720px] px-6 py-8">
      <Link href="/"><Logo /></Link>
      <article className="mt-14">
        <h1 className="font-display text-3xl font-medium tracking-tight">Про проєкт</h1>
        <div className="mt-6 space-y-4 text-[16px] leading-relaxed text-ink/85">
          <p>
            «Фін» — фінансовий планувальник, створений як курсовий проєкт у Житомирській політехніці.
            Перша версія з’явилась у 2025 році; у 2026-му застосунок пройшов реінжиніринг у межах
            дисципліни «Розробка та реінжиніринг програмних систем»: нова модель даних, захищений API,
            бюджети, цілі з внесками, прогноз витрат і новий інтерфейс.
          </p>
          <p>
            Авторка — Анастасія Лупашина, студентка магістратури зі спеціальності «Інженерія програмного
            забезпечення». Цікавлюся і фронтендом, і бекендом, а особливо задачами, де код допомагає
            людям ухвалювати кращі рішення щодо грошей.
          </p>
        </div>
        <dl className="mt-10 divide-y divide-line-soft border-y border-line">
          {
            CONTACTS.map((c) => (
              <div key={ c.label } className="flex gap-6 py-3 text-[15px]">
                <dt className="w-24 text-muted">{ c.label }</dt>
                <dd><a href={ c.href } className="text-forest hover:underline" target="_blank" rel="noreferrer">{ c.value }</a></dd>
              </div>
            ))
          }
        </dl>
      </article>
    </div>
  );
}
