'use client';

import { Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState, type CSSProperties, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { loginAction, oauthAction, registerAction, type AuthActionState } from '../../app/(auth)/actions';
import { Button, Spinner } from 'components/ui/Button';
import { Field } from 'components/ui/Field';
import { cn } from 'lib/cn';

export type OAuthAvailability = { google: boolean; github: boolean; showSetupHint: boolean };

const stagger = (i: number): CSSProperties => ({ animationDelay: `${80 + i * 60}ms` });

function Submit({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return <Button type="submit" loading={ pending } className="h-11 w-full text-[15px]">{ children }</Button>;
}

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function ProviderButton({ provider, children, icon }: { provider: 'google' | 'github'; children: ReactNode; icon: ReactNode }) {
  return (
    <form action={ oauthAction.bind(null, provider) }>
      <ProviderSubmit icon={ icon }>{ children }</ProviderSubmit>
    </form>
  );
}

function ProviderSubmit({ children, icon }: { children: ReactNode; icon: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={ pending }
      className="flex h-11 w-full items-center justify-center gap-3 rounded-[var(--radius-control)] border border-line bg-surface text-[15px] font-medium shadow-[0_1px_2px_rgba(22,33,27,0.06)] transition hover:-translate-y-px hover:border-[#c3cac1] hover:shadow-md disabled:opacity-60"
    >
      { pending ? <Spinner /> : icon }
      { children }
    </button>
  );
}

/** Кнопки входу через Google/GitHub зверху форми — найшвидший шлях для нового користувача. */
function OAuthBlock({ oauth, verb }: { oauth: OAuthAvailability; verb: string }) {
  const any = oauth.google || oauth.github;
  if (!any && !oauth.showSetupHint) return null;
  return (
    <div className="auth-rise" style={ stagger(1) }>
      <div className="grid gap-2">
        { oauth.google && <ProviderButton provider="google" icon={ <GoogleLogo /> }>{ verb } з Google</ProviderButton> }
        { oauth.github && <ProviderButton provider="github" icon={ <span className="font-bold">GH</span> }>{ verb } з GitHub</ProviderButton> }
        {
          !oauth.google && oauth.showSetupHint && (
            <div>
              <button
                type="button"
                disabled
                className="flex h-11 w-full cursor-not-allowed items-center justify-center gap-3 rounded-[var(--radius-control)] border border-dashed border-line text-[15px] font-medium text-faint"
              >
                <span className="grayscale"><GoogleLogo /></span>
                { verb } з Google
              </button>
              <p className="mt-1.5 text-[12px] text-faint">Щоб увімкнути, додайте GOOGLE_CLIENT_ID і GOOGLE_CLIENT_SECRET у .env (запустіть setup-google.cmd).</p>
            </div>
          )
        }
      </div>
      <div className="my-6 flex items-center gap-3 text-[13px] text-faint">
        <span className="h-px flex-1 bg-line" /> або через email <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}

function PasswordInput({ name, autoComplete, onChange, ...rest }: {
  name: string; autoComplete: string; onChange?: (v: string) => void; [k: string]: unknown;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        { ...rest }
        name={ name }
        type={ visible ? 'text' : 'password' }
        autoComplete={ autoComplete }
        className="control h-11 pr-11"
        onChange={ (e) => onChange?.(e.target.value) }
        required
      />
      <button
        type="button"
        onClick={ () => setVisible((v) => !v) }
        aria-label={ visible ? 'Сховати пароль' : 'Показати пароль' }
        className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1.5 text-faint hover:text-ink"
      >
        { visible ? <EyeOff size={ 17 } /> : <Eye size={ 17 } /> }
      </button>
    </div>
  );
}

function strength(p: string): { score: number; label: string } {
  let score = 0;
  if (p.length >= 8) score += 1;
  if (/\d/.test(p) && /[A-Za-zА-Яа-яІіЇїЄєҐґ]/.test(p)) score += 1;
  if (p.length >= 12 || /[^A-Za-z0-9А-Яа-яІіЇїЄєҐґ]/.test(p)) score += 1;
  return { score, label: ['Закороткий', 'Слабкий', 'Нормальний', 'Надійний'][score] };
}

function ErrorBanner({ message }: { message?: string }) {
  if (!message) return null;
  return <p role="alert" className="auth-shake rounded-lg bg-expense-soft px-4 py-3 text-sm text-expense">{ message }</p>;
}

const initial: AuthActionState = {};

export function LoginForm({ oauth }: { oauth: OAuthAvailability }) {
  const [state, action] = useActionState(loginAction, initial);
  return (
    <>
      <h1 className="auth-rise font-display text-[1.9rem] leading-tight font-medium tracking-tight" style={ stagger(0) }>З поверненням</h1>
      <p className="auth-rise mt-2 mb-8 text-[15px] text-muted" style={ stagger(0) }>
        Ще немає акаунта? <Link href="/registration" className="font-medium text-forest hover:underline">Зареєструйтеся</Link>
      </p>
      <OAuthBlock oauth={ oauth } verb="Увійти" />
      <form action={ action } className="flex flex-col gap-4">
        <ErrorBanner message={ state.error } key={ state.error } />
        <div className="auth-rise" style={ stagger(2) }>
          <Field label="Email">
            <input name="email" type="email" autoComplete="email" className="control h-11" defaultValue={ state.values?.email } required />
          </Field>
        </div>
        <div className="auth-rise" style={ stagger(3) }>
          <Field label="Пароль">
            <PasswordInput name="password" autoComplete="current-password" />
          </Field>
        </div>
        <div className="auth-rise pt-1" style={ stagger(4) }><Submit>Увійти</Submit></div>
      </form>
    </>
  );
}

export function RegisterForm({ oauth }: { oauth: OAuthAvailability }) {
  const [state, action] = useActionState(registerAction, initial);
  const [password, setPassword] = useState('');
  const fe = state.fieldErrors ?? {};
  const s = strength(password);
  return (
    <>
      <h1 className="auth-rise font-display text-[1.9rem] leading-tight font-medium tracking-tight" style={ stagger(0) }>Створіть акаунт</h1>
      <p className="auth-rise mt-2 mb-8 text-[15px] text-muted" style={ stagger(0) }>
        Уже зареєстровані? <Link href="/login" className="font-medium text-forest hover:underline">Увійдіть</Link>
      </p>
      <OAuthBlock oauth={ oauth } verb="Продовжити" />
      <form action={ action } className="flex flex-col gap-4" noValidate>
        <ErrorBanner message={ state.error } key={ state.error } />
        <div className="auth-rise" style={ stagger(2) }>
          <Field label="Імʼя" error={ fe.username }>
            <input name="username" autoComplete="nickname" className="control h-11" defaultValue={ state.values?.username } required />
          </Field>
        </div>
        <div className="auth-rise" style={ stagger(3) }>
          <Field label="Email" error={ fe.email }>
            <input name="email" type="email" autoComplete="email" className="control h-11" defaultValue={ state.values?.email } required />
          </Field>
        </div>
        <div className="auth-rise" style={ stagger(4) }>
          <Field label="Пароль" error={ fe.password }>
            <PasswordInput name="password" autoComplete="new-password" onChange={ setPassword } />
          </Field>
          <div className="mt-2 flex items-center gap-3" aria-live="polite">
            <div className="grid flex-1 grid-cols-3 gap-1">
              {
                [1, 2, 3].map((i) => (
                  <span
                    key={ i }
                    className={
                      cn(
                        'h-1 rounded-full transition-colors duration-300',
                        s.score >= i ? ['', 'bg-expense', 'bg-ochre', 'bg-income'][s.score] : 'bg-line',
                      )
                    }
                  />
                ))
              }
            </div>
            <span className="w-24 text-right text-[12px] text-muted">{ password ? s.label : '8+ символів, цифра' }</span>
          </div>
        </div>
        <div className="auth-rise pt-1" style={ stagger(5) }><Submit>Зареєструватися</Submit></div>
      </form>
    </>
  );
}
