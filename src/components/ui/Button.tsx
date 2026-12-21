import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from 'lib/cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

const variants: Record<Variant, string> = {
  primary: 'bg-forest text-white hover:bg-forest-600 active:bg-forest-700 disabled:bg-forest/50',
  secondary: 'bg-surface text-ink border border-line hover:border-[#c3cac1] hover:bg-sunken disabled:text-faint',
  ghost: 'text-muted hover:text-ink hover:bg-ink/5 disabled:text-faint',
  danger: 'bg-expense text-white hover:bg-[#8a3036] disabled:bg-expense/50',
};

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  loading?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({
  variant = 'primary', size = 'md', icon, loading, className, children, disabled, type = 'button', ...rest
}, ref) => (
  <button
    ref={ ref }
    type={ type }
    disabled={ disabled || loading }
    aria-busy={ loading || undefined }
    className={
      cn(
        'inline-flex shrink-0 items-center justify-center rounded-[var(--radius-control)] font-medium whitespace-nowrap',
        'transition-colors disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        className,
      )
    }
    { ...rest }
  >
    { loading ? <Spinner /> : icon }
    { children }
  </button>
));
Button.displayName = 'Button';

export function IconButton({
  label, className, children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={ label }
      title={ label }
      className={
        cn(
          'inline-flex h-8 w-8 items-center justify-center rounded-md text-muted transition-colors',
          'hover:bg-ink/5 hover:text-ink',
          className,
        )
      }
      { ...rest }
    >
      { children }
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={ cn('inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent', className) }
    />
  );
}
