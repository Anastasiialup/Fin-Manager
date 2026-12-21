'use client';

import {
  ArrowLeftRight, ChartColumn, FileDown, Gauge, LayoutDashboard, LogOut, Menu, PiggyBank, Repeat,
  Tags, Target, Upload, Wallet, X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Logo } from './Logo';
import { cn } from 'lib/cn';

const NAV_GROUPS = [
  {
    label: 'Гроші',
    items: [
      { href: '/dashboard', label: 'Огляд', icon: LayoutDashboard },
      { href: '/transactions', label: 'Операції', icon: ArrowLeftRight },
      { href: '/accounts', label: 'Рахунки', icon: Wallet },
      { href: '/jars', label: 'Скарбнички', icon: PiggyBank },
    ],
  },
  {
    label: 'Планування',
    items: [
      { href: '/budgets', label: 'Бюджети', icon: Gauge },
      { href: '/goals', label: 'Цілі', icon: Target },
      { href: '/recurring', label: 'Регулярні платежі', icon: Repeat },
    ],
  },
  {
    label: 'Аналіз',
    items: [
      { href: '/analytics', label: 'Аналітика', icon: ChartColumn },
      { href: '/reports', label: 'Звіти', icon: FileDown },
    ],
  },
  {
    label: 'Дані',
    items: [
      { href: '/import', label: 'Імпорт виписок', icon: Upload },
      { href: '/categories', label: 'Категорії й правила', icon: Tags },
    ],
  },
];

type SidebarProps = {
  user: { username: string; email: string; image: string | null };
  signOutAction: () => Promise<void>;
};

export function Sidebar({ user, signOutAction }: SidebarProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

  const nav = (
    <nav aria-label="Основна навігація" className="flex flex-col gap-2.5">
      {
        NAV_GROUPS.map((group) => (
          <div key={ group.label }>
            <p className="mb-0.5 px-3 text-[10.5px] font-medium tracking-wide text-white/40">{ group.label }</p>
            <div className="flex flex-col gap-0.5">
              {
                group.items.map(({ href, label, icon: Icon }) => {
                  // /dashboard/fin - окрема сторінка «Про Фін», тож «Огляд» підсвічується лише на самому /dashboard
                  const active = pathname === href || (href !== '/dashboard' && pathname.startsWith(`${href}/`));
                  return (
                    <Link
                      key={ href }
                      href={ href }
                      aria-current={ active ? 'page' : undefined }
                      className={
                        cn(
                          'flex items-center gap-3 rounded-lg px-3 py-[4px] text-[13.5px] transition-colors',
                          active ? 'bg-white/12 font-medium text-white' : 'text-white/70 hover:bg-white/6 hover:text-white',
                        )
                      }
                    >
                      <Icon size={ 16 } strokeWidth={ active ? 2.2 : 1.8 } aria-hidden />
                      { label }
                    </Link>
                  );
                })
              }
            </div>
          </div>
        ))
      }
    </nav>
  );

  const account = (
    <div className="flex items-center gap-1 border-t border-white/10 pt-3">
      <Link
        href="/profile"
        className={
          cn(
            'flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-white/6',
            pathname === '/profile' && 'bg-white/12',
          )
        }
      >
        <Avatar name={ user.username } src={ user.image } size={ 32 } />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-medium text-white">{ user.username }</span>
          <span className="block truncate text-[11.5px] text-white/55">{ user.email }</span>
        </span>
      </Link>
      <form action={ signOutAction }>
        <button
          type="submit"
          title="Вийти"
          aria-label="Вийти"
          className="rounded-lg p-2 text-white/55 transition-colors hover:bg-white/6 hover:text-white"
        >
          <LogOut size={ 17 } aria-hidden />
        </button>
      </form>
    </div>
  );

  return (
    <>
      { /* мобільна верхня панель */ }
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-paper/90 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/dashboard/fin" aria-label="Про Фін"><Logo /></Link>
        <button
          type="button"
          onClick={ () => setOpen(true) }
          aria-label="Відкрити меню"
          aria-expanded={ open }
          className="rounded-md p-2 text-ink hover:bg-ink/5"
        >
          <Menu size={ 22 } />
        </button>
      </div>

      {
        open && (
          <button
            type="button"
            aria-label="Закрити меню"
            className="fixed inset-0 z-40 bg-ink/40 lg:hidden"
            onClick={ () => setOpen(false) }
          />
        )
      }

      <aside
        className={
          cn(
            'fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col gap-4 bg-forest px-4 py-4 text-white',
            'transition-transform duration-200 lg:translate-x-0',
            open ? 'translate-x-0' : '-translate-x-full',
          )
        }
      >
        <div className="flex items-center justify-between px-2">
          <Link href="/dashboard/fin" className="text-white" aria-label="Про Фін"><Logo inverted /></Link>
          <button type="button" onClick={ () => setOpen(false) } aria-label="Закрити меню" className="rounded-md p-1 text-white/70 hover:text-white lg:hidden">
            <X size={ 20 } />
          </button>
        </div>
        <div className="sidebar-scroll -mx-1 flex-1 overflow-y-auto px-1">{ nav }</div>
        { account }
      </aside>
    </>
  );
}

export function Avatar({ name, src, size = 36 }: { name: string; src: string | null; size?: number }) {
  const initials = name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2)
    .toUpperCase();
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={ src } alt="" width={ size } height={ size } className="shrink-0 rounded-full object-cover" style={ { width: size, height: size } } />;
  }
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-mint font-display text-[12px] font-semibold text-forest"
      style={ { width: size, height: size } }
    >
      { initials || '?' }
    </span>
  );
}
