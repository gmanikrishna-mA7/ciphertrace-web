// Vercel project root: apps/web. Set the API origin per deployment environment.
const upstream = process.env.CIPHERTRACE_API_ORIGIN;
if (!upstream || new URL(upstream).origin !== upstream || !upstream.startsWith('https://')) {
  throw new Error('Set CIPHERTRACE_API_ORIGIN to the HTTPS API origin without a trailing slash.');
}

const pageRoutes = [
  '/login', '/invite', '/app', '/workspace', '/device-keys', '/investigate',
  '/owner/:path*', '/recipient/:path*', '/sessions/:path*', '/admin/:path*',
];

export const config = {
  framework: 'vite',
  buildCommand: 'npm run build:live',
  outputDirectory: 'dist',
  rewrites: [
    { source: '/api/v1/:path*', destination: upstream + '/api/v1/:path*' },
    ...pageRoutes.map(source => ({ source, destination: '/index.html' })),
  ],
  headers: [
    { source: '/(.*)', headers: [
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    ] },
    { source: '/api/v1/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
  ],
};
