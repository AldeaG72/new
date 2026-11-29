import "server-only";

// Cloudflare Turnstile (spec section 9): invisible challenge when joining the queue,
// verified on the server. Until real keys are set, Cloudflare's published test keys are
// used (they always pass), so the full flow is exercised end to end.
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000BB"; // invisible, always passes
const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";

export const turnstileSiteKey = () => process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || TURNSTILE_TEST_SITE_KEY;

export async function verifyTurnstile(token: string | undefined, ip?: string) {
  if (!token) return false;
  const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY || TURNSTILE_TEST_SECRET, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}
