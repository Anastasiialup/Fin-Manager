import type { ReactNode } from 'react';
import { cn } from 'lib/cn';

type PanelProps = {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  flush?: boolean;
};

export function Panel({
  title, description, actions, children, className, bodyClassName, flush,
}: PanelProps) {
  return (
    <section className={ cn('rounded-[var(--radius-panel)] border border-line bg-surface', className) }>
      {
        (title || actions) && (
          <header className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 pt-4 pb-3">
            <div className="min-w-0 flex-1">
              { title && <h2 className="text-[15px] font-semibold">{ title }</h2> }
              { description && <p className="text-[13px] text-muted">{ description }</p> }
            </div>
            { actions && <div className="flex items-center gap-2">{ actions }</div> }
          </header>
        )
      }
      <div className={ cn(!flush && 'px-5 pb-5', bodyClassName) }>{ children }</div>
    </section>
  );
}

export function PageHeader({
  title, description, actions,
}: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1">
        <h1 className="font-display text-[1.625rem] leading-tight font-medium tracking-tight">{ title }</h1>
        { description && <p className="mt-1 max-w-[60ch] text-sm text-muted">{ description }</p> }
      </div>
      { actions && <div className="flex flex-wrap items-center gap-2">{ actions }</div> }
    </div>
  );
}

export function EmptyState({
  icon, title, text, action,
}: { icon?: ReactNode; title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      { icon && <div className="mb-3 rounded-full bg-mint-soft p-3 text-forest">{ icon }</div> }
      <p className="font-medium">{ title }</p>
      { text && <p className="mt-1 max-w-[46ch] text-sm text-muted">{ text }</p> }
      { action && <div className="mt-4">{ action }</div> }
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={ cn('animate-pulse rounded-md bg-line-soft', className) } />;
}
