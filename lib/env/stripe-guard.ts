/**
 * Safety rule from the spec (section 9): the app must never run with a live Stripe key.
 * Called at server start (instrumentation.ts) and again wherever the Stripe client is created.
 */
export function assertStripeTestMode(env: NodeJS.ProcessEnv = process.env): void {
  const secret = env.STRIPE_SECRET_KEY;
  const publishable = env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;

  if (secret && !secret.startsWith("sk_test_")) {
    throw new Error(
      "[pulse] Refusing to start: STRIPE_SECRET_KEY is not a test key (must start with sk_test_).",
    );
  }
  if (publishable && !publishable.startsWith("pk_test_")) {
    throw new Error(
      "[pulse] Refusing to start: NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY is not a test key (must start with pk_test_).",
    );
  }
}
