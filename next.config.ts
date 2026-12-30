import type { NextConfig } from 'next';

/** Everything on our pages comes from our own server. So nothing else may be loaded, and nothing can be sent to anybody else: the AI key of a reader stays where it is, even if somebody got foreign code into a page. */
const rules = [
  "default-src 'self'", "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''), "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "media-src 'self' blob:", "font-src 'self' data:",
  "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

const config: NextConfig = {
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: [
    { key: 'Content-Security-Policy', value: rules },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
  ] }],
};
export default config;
