import "server-only";
import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";
import { RedisReservationStore } from "@/lib/redis/store";

// The Upstash Marketplace integration names its variables KV_REST_API_*.
const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;

export const redis = url && token ? new Redis({ url, token }) : null;

/** The launch engine's store (null without Redis, e.g. local dev). */
export const reservationStore = redis ? new RedisReservationStore(redis) : null;

function limiter(prefix: string, tokens: number, window: `${number} ${"s" | "m" | "h"}`) {
  return redis
    ? new Ratelimit({ redis, prefix: `rl:${prefix}`, limiter: Ratelimit.slidingWindow(tokens, window), analytics: false })
    : null;
}

/** Sliding-window limits from spec section 9 (more are added with the queue and checkout). */
export const limits = {
  demoLogin: limiter("demo-login", 10, "1 h"),
  reserve: limiter("reserve", 5, "1 m"), // spec 9: 5 / minute / user
  queueIp: limiter("queue-ip", 10, "1 m"), // spec B1.1: 10 / minute / IP
  queueUser: limiter("queue-user", 3, "1 m"), // spec B1.1: 3 / minute / user
  ai: limiter("ai", 10, "1 h"), // spec D1: 10 generations / hour / user
  signIn: limiter("sign-in", 10, "10 m"),
  signUp: limiter("sign-up", 5, "1 h"),
};

/** Returns true when allowed. Without Redis (local dev) everything is allowed. */
export async function allow(l: Ratelimit | null, key: string) {
  if (!l) return true;
  const { success } = await l.limit(key);
  return success;
}
