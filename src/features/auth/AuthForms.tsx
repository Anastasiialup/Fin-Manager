'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { loginAction, oauthAction, registerAction, type AuthActionState } from '../../app/(auth)/actions';
import { Button } from 'components/ui/Button';
import { Field } from 'components/ui/Field';

function Submit({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return <Button type="submit" loading={ pending } className="w-full">{ children }</Button>;
}

function OAuthButtons({ google, github }: { google: boolean; github: boolean }) {
  if (!google && !github) return null;
  return (
    <>
      <div className="my-6 flex items-center gap-3 text-[13px] text-faint">
        <span className="h-px flex-1 bg-line" /> або <span className="h-px flex-1 bg-line" />
      </div>
      <div className="grid gap-2">
        {
          google && (
            <form action={ oauthAction.bind(null, 'google') }>
              <Button type="submit" variant="secondary" className="w-full">Увійти через Google</Button>
            </form>
          )
        }
        {
          github && (
            <form action={ oauthAction.bind(null, 'github') }>
              <Button type="submit" variant="secondary" className="w-full">Увійти через GitHub</Button>
            </form>
          )
        }
      </div>
    </>
  );
}

const initial: AuthActionState = {};

export function LoginForm({ oauth }: { oauth: { google: boolean; github: boolean } }) {
  const [state, action] = useActionState(loginAction, initial);
  return (
    <>
      <h1 className="font-display text-2xl font-medium tracking-tight">Вхід</h1>
      <p className="mt-1 text-sm text-muted">
        Ще немає акаунта? <Link href="/registration" className="font-medium text-forest hover:underline">Зареєструйтеся</Link>
      </p>
      <form action={ action } className="mt-8 flex flex-col gap-4">
        { state.error && <p role="alert" className="rounded-lg bg-expense-soft px-4 py-3 text-sm text-expense">{ state.error }</p> }
        <Field label="Email">
          <input name="email" type="email" autoComplete="email" className="control" defaultValue={ state.values?.email } required autoFocus />
        </Field>
        <Field label="Пароль">
          <input name="password" type="password" autoComplete="current-password" className="control" required />
        </Field>
        <Submit>Увійти</Submit>
      </form>
      <OAuthButtons { ...oauth } />
    </>
  );
}

export function RegisterForm({ oauth }: { oauth: { google: boolean; github: boolean } }) {
  const [state, action] = useActionState(registerAction, initial);
  const fe = state.fieldErrors ?? {};
  return (
    <>
      <h1 className="font-display text-2xl font-medium tracking-tight">Створити акаунт</h1>
      <p className="mt-1 text-sm text-muted">
        Уже зареєстровані? <Link href="/login" className="font-medium text-forest hover:underline">Увійдіть</Link>
      </p>
      <form action={ action } className="mt-8 flex flex-col gap-4" noValidate>
        { state.error && <p role="alert" className="rounded-lg bg-expense-soft px-4 py-3 text-sm text-expense">{ state.error }</p> }
        <Field label="Імʼя" error={ fe.username }>
          <input name="username" autoComplete="nickname" className="control" defaultValue={ state.values?.username } required autoFocus />
        </Field>
        <Field label="Email" error={ fe.email }>
          <input name="email" type="email" autoComplete="email" className="control" defaultValue={ state.values?.email } required />
        </Field>
        <Field label="Пароль" hint="Щонайменше 8 символів, літера й цифра" error={ fe.password }>
          <input name="password" type="password" autoComplete="new-password" className="control" required />
        </Field>
        <Submit>Зареєструватися</Submit>
      </form>
      <OAuthButtons { ...oauth } />
    </>
  );
}
