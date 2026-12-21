import 'server-only';
import NextAuth from 'next-auth';
import type { Provider } from 'next-auth/providers';
import Credentials from 'next-auth/providers/credentials';
import GitHub from 'next-auth/providers/github';
import Google from 'next-auth/providers/google';
import { z } from 'zod';
import { getServices } from '../server/container';
import { authConfig } from './auth.config';

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const oauthProviders: Provider[] = [];
if (process.env.GOOGLE_CLIENT_ID) {
  oauthProviders.push(Google({
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  }));
}
if (process.env.GITHUB_CLIENT_ID) {
  oauthProviders.push(GitHub({
    clientId: process.env.GITHUB_CLIENT_ID,
    clientSecret: process.env.GITHUB_CLIENT_SECRET,
  }));
}

/** Які OAuth-провайдери налаштовані (кнопки входу показуються лише для них). */
export const enabledOAuth = {
  google: Boolean(process.env.GOOGLE_CLIENT_ID),
  github: Boolean(process.env.GITHUB_CLIENT_ID),
};

export const {
  handlers, signIn, signOut, auth,
} = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        return getServices().users.verifyCredentials(parsed.data.email, parsed.data.password);
      },
    }),
    ...oauthProviders,
  ],
  callbacks: {
    ...authConfig.callbacks,
    /*
     * У v1 вхід через Google падав для нового користувача (звернення до existing[0] після вставки),
     * а користувачі GitHub взагалі не потрапляли в БД. Тепер обидва провайдери
     * проходять через ensureOAuthUser, і в токен записується id з нашої БД.
     */
    async signIn({ user, account }) {
      if (!account || account.provider === 'credentials') return true;
      if (!user.email) return false;
      const dbUser = await getServices().users.ensureOAuthUser({
        email: user.email, name: user.name, image: user.image,
      });
      user.id = String(dbUser.id);
      user.username = dbUser.username;
      return true;
    },
  },
});

/** id поточного користувача або null. */
export async function currentUserId(): Promise<number | null> {
  const session = await auth();
  const id = Number(session?.user?.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}
