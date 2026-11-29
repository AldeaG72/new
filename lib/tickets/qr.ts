import { createHmac, timingSafeEqual } from "node:crypto";

// Rotating ticket QR (spec A5 + section 9): QR = ticketId + current 30-second window,
// signed with HMAC-SHA256(TICKET_SIGNING_SECRET). A screenshot stops working within a
// minute, so a ticket can't be resold as an image. Format: bz1.<ticketId>.<window>.<sig>

export const QR_WINDOW_MS = 30_000;
const PREFIX = "bz1";

const secret = () => {
  const s = process.env.TICKET_SIGNING_SECRET;
  if (!s || s.length < 16) throw new Error("TICKET_SIGNING_SECRET is not set");
  return s;
};

const windowOf = (now: number) => Math.floor(now / QR_WINDOW_MS);
const sign = (ticketId: string, window: number) =>
  createHmac("sha256", secret()).update(`${ticketId}:${window}`).digest("base64url").slice(0, 22);

export function qrToken(ticketId: string, now = Date.now()) {
  const w = windowOf(now);
  return { token: `${PREFIX}.${ticketId}.${w}.${sign(ticketId, w)}`, validUntil: (w + 1) * QR_WINDOW_MS };
}

export type QrCheck =
  | { ok: true; ticketId: string; ageMs: number }
  | { ok: false; reason: "malformed" | "bad_signature" | "expired" | "future" };

/** Accepts the current and the previous window only (a code is never valid for more than 60 s). */
export function verifyQrToken(token: string, now = Date.now()): QrCheck {
  const [prefix, ticketId, w, sig] = token.trim().split(".");
  const window = Number(w);
  if (prefix !== PREFIX || !ticketId || !Number.isInteger(window) || !sig) return { ok: false, reason: "malformed" };
  const expected = Buffer.from(sign(ticketId, window));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "bad_signature" };
  const current = windowOf(now);
  if (window > current) return { ok: false, reason: "future" };
  if (current - window > 1) return { ok: false, reason: "expired" };
  return { ok: true, ticketId, ageMs: now - window * QR_WINDOW_MS };
}
