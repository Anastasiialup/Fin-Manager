'use client';

import { useState, type ReactNode } from 'react';
import { Sidebar, type SidebarProps } from './Sidebar';
import { cn } from 'lib/cn';
import { SIDEBAR_COOKIE } from 'lib/sidebar';

type AppShellProps = Pick<SidebarProps, 'user' | 'signOutAction'> & {
  initialCollapsed: boolean;
  children: ReactNode;
};

/** Каркас сторінок застосунку: бічна панель (повна або згорнута до іконок) і вміст, що займає решту ширини. */
export function AppShell({ user, signOutAction, initialCollapsed, children }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);

  // стан лежить у cookie, а не в localStorage: сервер одразу віддає потрібну ширину, і панель не «стрибає» після завантаження
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? '1' : '0'}; path=/; max-age=31536000; samesite=lax`;
  };

  return (
    <div className="min-h-dvh">
      <Sidebar user={ user } signOutAction={ signOutAction } collapsed={ collapsed } onToggle={ toggle } />
      <main className={ cn('transition-[padding] duration-200', collapsed ? 'lg:pl-[72px]' : 'lg:pl-[248px]') }>
        <div className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 lg:px-10 lg:py-9">{ children }</div>
      </main>
    </div>
  );
}
