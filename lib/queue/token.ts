import { jwtVerify, SignJWT } from "jose";

// Queue access token (spec B1.5): JWT HS256 with eventId, userId, queueId, 10-minute expiry,
// stored in an httpOnly cookie. Works in Node and in the Edge middleware.

export const queueCookie = (slug: string) => `qt_${slug}`;
const key = () => new TextEncoder().encode(process.env.QUEUE_TOKEN_SECRET ?? "");

export type QueueClaims = { eventId: string; userId: string; queueId: string; cycle: number; slug: string };

export async function signQueueToken(c: QueueClaims) {
  return new SignJWT({ ...c })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(key());
}

export async function verifyQueueToken(token: string | undefined | null): Promise<QueueClaims | null> {
  if (!token || !process.env.QUEUE_TOKEN_SECRET) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return payload as unknown as QueueClaims;
  } catch {
    return null;
  }
}
