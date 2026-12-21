'use client';

import {
  ArrowLeftRight, ChartColumn, Gauge, LayoutDashboard, LogOut, Menu, Tags, Target, X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Logo } from './Logo';
import { cn } from 'lib/cn';

const NAV = [
  { href: '/dashboard', label: 'Огляд', icon: LayoutDashboard },
  { href: '/transactions', label: 'Операції', icon: ArrowLeftRight },
  { href: '/budgets', label: 'Бюджети', icon: Gauge },
  { href: '/goals', label: 'Цілі', icon: Target },
  { href: '/analytics', label: 'Аналітика', icon: ChartColumn },
  { href: '/categories', label: 'Категорії', icon: Tags },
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
    <nav aria-label="Основна навігація" className="flex flex-col gap-0.5">
      {
        NAV.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={ href }
              href={ href }
              aria-current={ active ? 'page' : undefined }
              className={
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] transition-colors',
                  active ? 'bg-white/12 font-medium text-white' : 'text-white/70 hover:bg-white/6 hover:text-white',
                )
              }
            >
              <Icon size={ 18 } strokeWidth={ active ? 2.2 : 1.8 } aria-hidden />
              { label }
            </Link>
          );
        })
      }
    </nav>
  );

  const account = (
    <div className="border-t border-white/10 pt-4">
      <Link
        href="/profile"
        className={
          cn(
            'flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-white/6',
            pathname === '/profile' && 'bg-white/12',
          )
        }
      >
        <Avatar name={ user.username } src={ user.image } />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-medium text-white">{ user.username }</span>
          <span className="block truncate text-[12px] text-white/55">{ user.email }</span>
        </span>
      </Link>
      <form action={ signOutAction }>
        <button
          type="submit"
          className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[13px] text-white/60 hover:bg-white/6 hover:text-white"
        >
          <LogOut size={ 16 } aria-hidden /> Вийти
        </button>
      </form>
    </div>
  );

  return (
    <>
      { /* мобільна верхня панель */ }
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-paper/90 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/dashboard"><Logo /></Link>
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
            'fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col gap-6 bg-forest px-4 py-5 text-white',
            'transition-transform duration-200 lg:translate-x-0',
            open ? 'translate-x-0' : '-translate-x-full',
          )
        }
      >
        <div className="flex items-center justify-between px-2">
          <Link href="/dashboard" className="text-white"><Logo inverted /></Link>
          <button type="button" onClick={ () => setOpen(false) } aria-label="Закрити меню" className="rounded-md p-1 text-white/70 hover:text-white lg:hidden">
            <X size={ 20 } />
          </button>
        </div>
        <div className="flex-1">{ nav }</div>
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
