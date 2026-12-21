import type { NextAuthConfig } from 'next-auth';

/*
 * Edge-сумісна частина конфігурації Auth.js: без БД і bcrypt.
 * Її використовує middleware (працює в Edge Runtime). У v1 middleware імпортував
 * повну конфігурацію разом із bcryptjs і драйвером БД, через що збірка видавала
 * попередження Edge Runtime, а розмір middleware сягав 161 kB.
 */

type SessionUser = {
  id: string;
  email: string;
  username: string;
};

declare module 'next-auth' {
  interface Session {
    user: SessionUser & { image?: string | null; name?: string | null };
  }
  interface User {
    username?: string;
  }
}

const PUBLIC_PATHS = ['/', '/login', '/registration', '/about'];
const GUEST_ONLY_PATHS = ['/', '/login', '/registration'];

export const authConfig = {
  session: { strategy: 'jwt', maxAge: 60 * 60 * 24 * 14 },
  pages: { signIn: '/login' },
  trustHost: true,
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      const signedIn = Boolean(auth?.user);
      if (signedIn && GUEST_ONLY_PATHS.includes(pathname)) {
        return Response.redirect(new URL('/dashboard', request.nextUrl));
      }
      if (PUBLIC_PATHS.includes(pathname)) return true;
      return signedIn;
    },
    jwt({ token, user }) {
      if (user?.id) {
        token.id = user.id;
        token.username = user.username ?? user.name ?? '';
      }
      return token;
    },
    session({ session, token }) {
      if (token.id) {
        session.user.id = String(token.id);
        session.user.username = String(token.username ?? '');
        session.user.email = String(token.email ?? '');
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
