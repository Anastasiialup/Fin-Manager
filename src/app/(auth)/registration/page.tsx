import type { Metadata } from 'next';
import { RegisterForm } from 'features/auth/AuthForms';
import { enabledOAuth } from 'lib/auth';

export const metadata: Metadata = { title: 'Реєстрація' };

export default function RegistrationPage() {
  return <RegisterForm oauth={ { ...enabledOAuth, showSetupHint: process.env.NODE_ENV !== 'production' } } />;
}
