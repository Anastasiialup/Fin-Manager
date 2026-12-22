import { cn } from 'lib/cn';

export function Logo({ className, inverted, textClassName }: { className?: string; inverted?: boolean; textClassName?: string }) {
  return (
    <span className={ cn('inline-flex items-center gap-2.5', className) }>
      <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden>
        <rect width="30" height="30" rx="8" fill={ inverted ? '#d6e8dc' : '#1d4734' } />
        <path
          d="M9 21.5V8.5h11M9 14.5h8.5"
          stroke={ inverted ? '#1d4734' : '#d6e8dc' }
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <circle cx="21" cy="20.5" r="2.2" fill={ inverted ? '#b07a1e' : '#e0b25c' } />
      </svg>
      <span className={ cn('font-display text-[19px] font-semibold tracking-tight', textClassName) }>Фін</span>
    </span>
  );
}
