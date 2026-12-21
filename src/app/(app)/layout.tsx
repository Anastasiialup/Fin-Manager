import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { Sidebar } from 'components/layout/Sidebar';
import type { ProfileDto } from 'features/types';
import { auth, signOut } from 'lib/auth';
import { core } from 'lib/services';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  const userId = Number(session?.user?.id);
  if (!userId) redirect('/login');

  // сесія є, а користувача вже немає (акаунт видалено) — очищаємо cookie, інакше middleware зациклить редиректи
  const profile = await core<ProfileDto>('/profile', { userId }).catch(() => null);
  if (!profile) redirect('/api/session/reset');

  // регулярні платежі, дата яких настала, створюються при відкритті застосунку (ідемпотентно)
  await core('/recurring/materialize', { userId, method: 'POST' }).catch((err) => {
    // eslint-disable-next-line no-console
    console.error('[recurring] materialize failed', err);
  });

  async function signOutAction() {
    'use server';

    await signOut({ redirectTo: '/login' });
  }

  return (
    <div className="min-h-dvh">
      <Sidebar
        user={ { username: profile.username, email: profile.email, image: profile.profileImage } }
        signOutAction={ signOutAction }
      />
      <main className="lg:pl-[248px]">
        <div className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 lg:px-10 lg:py-9">{ children }</div>
      </main>
    </div>
  );
}
