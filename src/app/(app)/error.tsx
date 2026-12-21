'use client';

import { Button } from 'components/ui/Button';

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[var(--radius-panel)] border border-line bg-surface p-8">
      <h1 className="font-display text-xl font-medium">Не вдалося завантажити сторінку</h1>
      <p className="max-w-[50ch] text-sm text-muted">
        Можливо, немає з’єднання з базою даних. Перевірте інтернет і спробуйте ще раз.
      </p>
      <Button onClick={ reset }>Спробувати ще раз</Button>
    </div>
  );
}
