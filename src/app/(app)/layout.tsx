import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppShell } from 'components/layout/AppShell';
import type { ProfileDto } from 'features/types';
import { auth, signOut } from 'lib/auth';
import { core } from 'lib/services';
import { SIDEBAR_COOKIE } from 'lib/sidebar';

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
    <AppShell
      user={ { username: profile.username, email: profile.email, image: profile.profileImage } }
      signOutAction={ signOutAction }
      initialCollapsed={ (await cookies()).get(SIDEBAR_COOKIE)?.value === '1' }
    >
      { children }
    </AppShell>
  );
}
