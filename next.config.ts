import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // шрифт з кирилицею для PDF-звітів має потрапити у серверну збірку (Vercel)
  outputFileTracingIncludes: { '/api/reports': ['./assets/fonts/**'] },
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'ik.imagekit.io' }],
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  // старі адреси v1 продовжують працювати
  async redirects() {
    return [
      { source: '/home', destination: '/dashboard', permanent: true },
      { source: '/wallet', destination: '/dashboard', permanent: true },
      { source: '/financial-records', destination: '/transactions', permanent: true },
      { source: '/statistics', destination: '/analytics', permanent: true },
    ];
  },
};

export default nextConfig;
