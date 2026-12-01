import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { assertStripeTestMode } from "./lib/env/stripe-guard";

// Fail the build (and therefore any Vercel deploy) if a live Stripe key is configured.
assertStripeTestMode();

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

// Security headers (audit 2026-12-01, finding 5). The CSP lists every outside origin the pages
// use: Supabase (data + Realtime), Stripe (payment form), Cloudflare Turnstile (queue check),
// OpenStreetMap (venue map). 'unsafe-inline' stays for scripts because Next.js inlines its
// boot data; the policy still blocks scripts from any other site, plugins, and framing.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://js.stripe.com https://*.js.stripe.com https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.stripe.com https://*.stripe.com https://*.stripe.network https://challenges.cloudflare.com",
  "frame-src https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://challenges.cloudflare.com https://www.openstreetmap.org",
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The gate scanner needs the camera; Stripe's wallet buttons need the Payment Request API.
  { key: "Permissions-Policy", value: 'camera=(self), microphone=(), geolocation=(), payment=(self "https://js.stripe.com")' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // The migration runner reads the SQL files at request time.
  outputFileTracingIncludes: {
    "/api/admin/db": ["./supabase/migrations/*.sql"],
    // The admin media gallery lists the cover files and their license sources.
    "/admin/**": ["./public/covers/*"],
  },
};

export default withNextIntl(nextConfig);
