import type { Metadata } from 'next';
import { LoginForm } from 'features/auth/AuthForms';
import { enabledOAuth } from 'lib/auth';

export const metadata: Metadata = { title: 'Вхід' };

export default function LoginPage() {
  return <LoginForm oauth={ { ...enabledOAuth, showSetupHint: process.env.NODE_ENV !== 'production' } } />;
}
