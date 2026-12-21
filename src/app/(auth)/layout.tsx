import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from 'components/layout/Logo';
import { AuthShowcase } from 'features/auth/AuthShowcase';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="flex flex-col bg-surface/70 px-6 py-8 backdrop-blur-sm sm:px-12">
        <Link href="/" className="auth-rise self-start" style={ { animationDelay: '0ms' } }><Logo /></Link>
        <div className="flex flex-1 items-center">
          <div className="w-full max-w-[380px] py-10">{ children }</div>
        </div>
        <p className="text-[12px] text-faint">Курсовий проєкт, Житомирська політехніка</p>
      </div>
      <AuthShowcase />
    </div>
  );
}
