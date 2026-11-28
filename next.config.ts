import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { assertStripeTestMode } from "./lib/env/stripe-guard";

// Fail the build (and therefore any Vercel deploy) if a live Stripe key is configured.
assertStripeTestMode();

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The migration runner reads the SQL files at request time.
  outputFileTracingIncludes: {
    "/api/admin/db": ["./supabase/migrations/*.sql"],
  },
};

export default withNextIntl(nextConfig);
