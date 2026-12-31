/** @type {import('next').NextConfig} */
const securityHeaders = [
  // Prevent this app from ever being framed (clickjacking protection).
  { key: 'X-Frame-Options', value: 'DENY' },
  // Stop the browser from guessing content types.
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Don't leak the current URL to third parties on outbound links.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Vercel serves the production app over HTTPS; browsers ignore HSTS over HTTP.
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
  // Lock down which browser features this app can request.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  // Only allow scripts/styles/connections we actually need.
  // 'unsafe-inline' on style-src is required by Next.js's built-in style injection;
  // there is no inline script execution anywhere in this app.
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false, // don't advertise the framework/version to attackers
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

module.exports = nextConfig;
