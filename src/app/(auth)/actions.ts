'use server';

import { AuthError } from 'next-auth';
import { signIn } from 'lib/auth';
import { core, ServiceError } from 'lib/services';

export type AuthActionState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
};

/*
 * У v1 реєстрація виводила пароль у консоль сервера (console.log(params)),
 * не мала жодних вимог до пароля і вимагала вводити URL аватарки вручну.
 */

export async function loginAction(_: AuthActionState, form: FormData): Promise<AuthActionState> {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  if (!email || !password) return { error: 'Введіть email і пароль', values: { email } };

  try {
    await signIn('credentials', { email, password, redirectTo: '/dashboard' });
  } catch (err) {
    if (err instanceof AuthError) return { error: 'Невірний email або пароль', values: { email } };
    throw err; // NEXT_REDIRECT має пройти далі
  }
  return {};
}

export async function registerAction(_: AuthActionState, form: FormData): Promise<AuthActionState> {
  const values = {
    username: String(form.get('username') ?? ''),
    email: String(form.get('email') ?? ''),
    password: String(form.get('password') ?? ''),
  };
  const safeValues = { username: values.username, email: values.email };

  // перевірку полів і створення користувача виконує основний сервіс
  try {
    await core('/internal/auth/register', { method: 'POST', body: values });
  } catch (err) {
    if (!(err instanceof ServiceError)) throw err;
    if (err.code === 'VALIDATION_ERROR' && Array.isArray(err.details)) {
      const fieldErrors: Record<string, string> = {};
      for (const d of err.details as { path: string; message: string }[]) {
        const key = d.path.split('.')[0];
        fieldErrors[key] ??= d.message;
      }
      return { fieldErrors, values: safeValues };
    }
    return { error: err.message, values: safeValues };
  }

  await signIn('credentials', {
    email: values.email.trim(), password: values.password, redirectTo: '/dashboard?welcome=1',
  });
  return {};
}

export async function oauthAction(provider: 'google' | 'github') {
  await signIn(provider, { redirectTo: '/dashboard' });
}
