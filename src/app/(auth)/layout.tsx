import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from 'components/layout/Logo';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/" className="self-start"><Logo /></Link>
        <div className="flex flex-1 items-center">
          <div className="w-full max-w-sm py-10">{ children }</div>
        </div>
      </div>
      <aside className="relative hidden overflow-hidden bg-forest p-12 text-white lg:flex lg:flex-col lg:justify-end">
        <svg className="absolute inset-0 h-full w-full opacity-[0.08]" aria-hidden>
          <defs>
            <pattern id="ledger" width="56" height="28" patternUnits="userSpaceOnUse">
              <path d="M0 27.5H56" stroke="#fff" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#ledger)" />
        </svg>
        <div className="relative max-w-md">
          <p className="font-display text-[2rem] leading-[1.15] font-medium tracking-tight">
            Кожна гривня має своє місце.
          </p>
          <p className="mt-4 text-white/70">
            Записуйте доходи й витрати, задавайте ліміти на місяць і дивіться, коли досягнете своїх цілей.
          </p>
        </div>
      </aside>
    </div>
  );
}
