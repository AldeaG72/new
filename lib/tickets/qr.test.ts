import { beforeAll, describe, expect, it } from "vitest";
import { qrToken, verifyQrToken, QR_WINDOW_MS } from "./qr";

beforeAll(() => {
  process.env.TICKET_SIGNING_SECRET = "test-secret-at-least-16-chars";
});

describe("rotating ticket QR", () => {
  const t0 = 1_800_000_000_000;

  it("accepts a fresh code", () => {
    const { token } = qrToken("ticket-1", t0);
    expect(verifyQrToken(token, t0 + 5_000)).toMatchObject({ ok: true, ticketId: "ticket-1" });
  });

  it("rejects a code older than 60 seconds (screenshot)", () => {
    const { token } = qrToken("ticket-1", t0);
    expect(verifyQrToken(token, t0 + 2 * QR_WINDOW_MS + 1)).toMatchObject({ ok: false, reason: "expired" });
  });

  it("rejects a forged or altered code", () => {
    const { token } = qrToken("ticket-1", t0);
    const forged = token.replace("ticket-1", "ticket-2");
    expect(verifyQrToken(forged, t0)).toMatchObject({ ok: false, reason: "bad_signature" });
    expect(verifyQrToken("hello", t0)).toMatchObject({ ok: false, reason: "malformed" });
  });

  it("changes every 30 seconds", () => {
    expect(qrToken("ticket-1", t0).token).not.toBe(qrToken("ticket-1", t0 + QR_WINDOW_MS).token);
  });
});
