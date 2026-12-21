import NextAuth from 'next-auth';
import { authConfig } from './lib/auth.config';

/*
 * Захист сторінок. API-маршрути перевіряють сесію самі (src/server/http/handler.ts)
 * і повертають 401 у форматі JSON, а не редирект на сторінку входу.
 */
export default NextAuth(authConfig).auth;

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|icon.svg|images).*)'],
};
