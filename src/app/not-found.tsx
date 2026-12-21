import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="font-display text-5xl font-medium">404</p>
      <p className="text-muted">Такої сторінки немає.</p>
      <Link href="/dashboard" className="font-medium text-forest hover:underline">Повернутися до огляду</Link>
    </div>
  );
}
