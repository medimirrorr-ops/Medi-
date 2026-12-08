import { fileURLToPath } from 'node:url';

// Video visits can open inside the appointment page only on a video server that allows embedding: a self-hosted
// Jitsi or 8x8 JaaS. Set VIDEO_EMBED_ORIGIN (e.g. https://meet.example.in) to the same server as the API's
// VIDEO_BASE_URL. Without it (the default meet.jit.si, which limits embedded calls to 5 minutes), the call opens
// in a new tab or in the Jitsi Meet app, with no time limit.
const videoEmbed = (process.env.VIDEO_EMBED_ORIGIN || '').replace(/\/+$/, '');
// Novu inbox (portal header): its API and live socket. Off unless NOVU_INBOX=1 at build time; EU accounts set
// NOVU_API_URL / NOVU_SOCKET_URL to the eu. hosts.
const novuHosts = process.env.NOVU_INBOX === '1'
  ? ` ${(process.env.NOVU_API_URL || 'https://api.novu.co').replace(/\/+$/, '')} ${(process.env.NOVU_SOCKET_URL || 'wss://socket.novu.co').replace(/\/+$/, '')}`
  : '';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // End-to-end tests build into their own folder, so a `next dev` running on port 3000 is never disturbed.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
  env: { NEXT_PUBLIC_VIDEO_EMBED_ORIGIN: videoEmbed },
  // Docker builds set NEXT_OUTPUT=standalone (a small self-contained server); `next start` uses the normal output.
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' } : {}),
  experimental: { externalDir: true },
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  // The care-network API (services/api) is served under the same origin, so cookies stay first-party
  // and the CSP can keep connect-src 'self'.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${process.env.API_URL ?? 'http://127.0.0.1:8000'}/:path*` }];
  },
  async headers() {
    const csp = [
      "default-src 'self'",
      // Google Identity Services (the "Continue with Google" button) is the only third-party code, and only on log in.
      "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client",
      `frame-src https://accounts.google.com${videoEmbed ? ` ${videoEmbed}` : ''}`,
      "worker-src 'self' blob:",
      `connect-src 'self' https://accounts.google.com/gsi/${novuHosts}`, // the API is same-origin (/api); plus Novu when on
      "img-src 'self' blob: data: https://*.googleusercontent.com",
      "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
      "font-src 'self'",
      "media-src 'self' blob:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ');
    const security = [
      ...(process.env.NODE_ENV === 'production' ? [{ key: 'Content-Security-Policy', value: csp }] : []),
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      {
        key: 'Permissions-Policy',
        value: videoEmbed
          ? `camera=(self "${videoEmbed}"), microphone=(self "${videoEmbed}"), display-capture=(self "${videoEmbed}"), fullscreen=(self "${videoEmbed}"), geolocation=(self)`
          : 'camera=(self), microphone=(), geolocation=(self)',
      },
      ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
    ];
    return [
      { source: '/:path*', headers: security },
      ...['/app/:path*', '/patient/:path*', '/doctor/:path*', '/shop/:path*', '/partner/:path*', '/admin/:path*', '/profile', '/notifications', '/login', '/signup'].map(
        (source) => ({ source, headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }),
      ),
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
      { source: '/model/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }] },
    ];
  },
};
export default nextConfig;
