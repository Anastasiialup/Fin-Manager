import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';
import { cn } from 'lib/cn';

type FieldProps = {
  label: string;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: ReactElement<Record<string, unknown>>;
};

/** Підпис, підказка й помилка поля, зв'язані з контролом через aria-атрибути. */
export function Field({
  label, hint, error, className, children,
}: FieldProps) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  const control = isValidElement(children)
    ? cloneElement(children, {
      id,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': describedBy,
    })
    : children;

  return (
    <div className={ cn('flex flex-col gap-1.5', className) }>
      <label htmlFor={ id } className="text-[13px] font-medium text-ink">{ label }</label>
      { control }
      {
        error
          ? <p id={ `${id}-error` } className="text-[13px] text-expense">{ error }</p>
          : hint && <p id={ `${id}-hint` } className="text-[13px] text-muted">{ hint }</p>
      }
    </div>
  );
}
