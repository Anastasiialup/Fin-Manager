'use server';

import { AuthError } from 'next-auth';
import { signIn } from 'lib/auth';
import { getServices } from 'server/container';
import { AppError } from 'server/http/errors';
import { registerSchema } from 'server/modules/users/users.service';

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
  const parsed = registerSchema.safeParse(values);
  const safeValues = { username: values.username, email: values.email };
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      fieldErrors[key] ??= issue.message;
    }
    return { fieldErrors, values: safeValues };
  }

  try {
    await getServices().users.register(parsed.data);
  } catch (err) {
    if (err instanceof AppError) return { error: err.message, values: safeValues };
    throw err;
  }

  await signIn('credentials', {
    email: parsed.data.email, password: parsed.data.password, redirectTo: '/dashboard?welcome=1',
  });
  return {};
}

export async function oauthAction(provider: 'google' | 'github') {
  await signIn(provider, { redirectTo: '/dashboard' });
}
