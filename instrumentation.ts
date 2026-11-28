import { assertStripeTestMode } from "@/lib/env/stripe-guard";

// Runs once when a server instance boots (Node and Edge runtimes).
export function register() {
  assertStripeTestMode();
}
