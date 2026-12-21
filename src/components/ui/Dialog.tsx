'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from './Button';

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
};

/**
 * Модальне вікно на основі нативного <dialog>: фокус, Esc і блокування фону
 * забезпечує браузер. У v1 модалка була div-ом без керування фокусом.
 */
export function Dialog({
  open, onClose, title, description, children, footer, wide,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ ref }
      className="modal"
      style={ wide ? { width: 'min(42rem, calc(100vw - 2rem))' } : undefined }
      onClose={ onClose }
      onCancel={ (e) => { e.preventDefault(); onClose(); } }
      onClick={ (e) => { if (e.target === ref.current) onClose(); } }
      aria-labelledby="dialog-title"
    >
      {
        open && (
          <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
            <header className="flex items-start gap-4 px-6 pt-5 pb-4">
              <div className="flex-1">
                <h2 id="dialog-title" className="font-display text-lg font-medium tracking-tight">{ title }</h2>
                { description && <p className="mt-1 text-sm text-muted">{ description }</p> }
              </div>
              <button
                type="button"
                onClick={ onClose }
                aria-label="Закрити"
                className="-mr-2 rounded-md p-1.5 text-muted hover:bg-ink/5 hover:text-ink"
              >
                <X size={ 18 } />
              </button>
            </header>
            <div className="overflow-y-auto px-6 pb-2">{ children }</div>
            { footer && <footer className="flex justify-end gap-2 border-t border-line-soft px-6 py-4">{ footer }</footer> }
          </div>
        )
      }
    </dialog>
  );
}

type ConfirmProps = {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
  loading?: boolean;
};

export function ConfirmDialog({
  open, title, message, confirmLabel, onConfirm, onClose, loading,
}: ConfirmProps) {
  return (
    <Dialog
      open={ open }
      onClose={ onClose }
      title={ title }
      footer={
        (
          <>
            <Button variant="secondary" onClick={ onClose }>Скасувати</Button>
            <Button variant="danger" onClick={ onConfirm } loading={ loading }>{ confirmLabel }</Button>
          </>
        )
      }
    >
      <p className="pb-4 text-sm text-muted">{ message }</p>
    </Dialog>
  );
}
