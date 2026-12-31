import type { NextConfig } from "next";

// A partial Content-Security-Policy: it blocks framing, plugins, <base> hijacking and off-site form posts.
// script-src/style-src are deliberately not restricted: Next.js inlines bootstrap scripts, and a strict
// script policy needs per-request nonces from a proxy, which would also make every page dynamic per nonce.
const contentSecurityPolicy = ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"].join('; ');
const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // The applicant selfie capture needs the camera on this origin only.
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
  // HTTPS-only deployments (production and staging); never sent by the local development server.
  ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
];

// The live demo (AGENTS.md "Live demo") exists only on a development server started with DEMO_MODE=1. Every other build
// gets src/demo/disabled in place of src/demo/router, so no fictional record or demo answer is bundled.
const demoBuild = process.env.DEMO_MODE === '1' && process.env.NODE_ENV !== 'production';
const config: NextConfig = {
 poweredByHeader: false,
 // The demo's map is a still drawing, so nothing reaches the network; every other build is without it. DEMO_REAL_MAP=1 is only for working on the real one.
 env: { NEXT_PUBLIC_STILL_MAP: demoBuild && process.env.DEMO_REAL_MAP !== '1' ? '1' : '' },
 // The visual check (scripts/check-visual.mjs) runs the demo with Turbopack, which needs less memory, and opens every page for
 // several roles: without onDemandEntries the server drops a page 60 seconds after its last visit and compiles it again.
 // The webpack replacement below isn't lost: it only applies when this is not the demo.
 ...(demoBuild && process.env.DEMO_FOR_CHECK === '1' ? { turbopack: {}, onDemandEntries: { maxInactiveAge: 3600_000, pagesBufferLength: 200 } } : {}),
 webpack(webpackConfig, { webpack }) {
  if (!demoBuild) webpackConfig.plugins.push(new webpack.NormalModuleReplacementPlugin(/[\\/]demo[\\/]router$/, (resource: { request: string }) => { resource.request = resource.request.replace(/router$/, 'disabled'); }));
  return webpackConfig;
 },
 // Development request logs stay off: applicant paths and query strings are not written to the terminal.
 logging: { incomingRequests: false },
 async headers() { return [
  { source: '/:path*', headers: securityHeaders },
  // Applicant pages: no Referer at all (overrides the default above), never cached, never indexed.
  { source: '/apply/:path*', headers: [
   { key: 'Referrer-Policy', value: 'no-referrer' },
   { key: 'Cache-Control', value: 'no-store, private' },
   { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  ] },
  // Driver application pages: the same rules (the link token lives in the fragment; answers include an SSN).
  { source: '/driver/:path*', headers: [
   { key: 'Referrer-Policy', value: 'no-referrer' },
   { key: 'Cache-Control', value: 'no-store, private' },
   { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  ] },
  // A new staff member's sign-up link (section 104): the same rules.
  { source: '/sign-up/:path*', headers: [
   { key: 'Referrer-Policy', value: 'no-referrer' },
   { key: 'Cache-Control', value: 'no-store, private' },
   { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  ] },
 ]; },
};
export default config;
