import '@fontsource-variable/onest';
import '@fontsource-variable/unbounded';
import 'react-toastify/dist/ReactToastify.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Toaster } from 'components/layout/Toaster';

export const metadata: Metadata = {
  title: { default: 'Фін — фінансовий планувальник', template: '%s · Фін' },
  description: 'Облік доходів і витрат, бюджети, цілі та аналітика особистих фінансів.',
};

export const viewport: Viewport = { themeColor: '#1d4734' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="uk">
      <body>
        { children }
        <Toaster />
      </body>
    </html>
  );
}
