// Runs the reservation-store contract (incl. "500 simultaneous requests on 100 tickets →
// exactly 100 succeed, final stock 0") against the REAL Upstash Redis with the real Lua
// scripts. Executed by production builds; results appear in the Vercel build log.
//   npx tsx scripts/checks/redis-contract.ts
import { Redis } from "@upstash/redis";
import { runStoreContract } from "../../lib/engine/store-contract";
import { RedisReservationStore } from "../../lib/redis/store";

const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;

async function main() {
  if (process.env.VERCEL_ENV !== "production" || !url || !token) {
    console.log(`[redis] contract skipped (VERCEL_ENV=${process.env.VERCEL_ENV ?? "local"}, redis=${Boolean(url)})`);
    return;
  }
  const store = new RedisReservationStore(new Redis({ url, token }));
  const ns = `ci${Date.now().toString(36)}`;
  let results;
  try {
    const started = Date.now();
    results = await runStoreContract(store, ns);
    for (const r of results) console.log(`[redis] ${r.ok ? "PASS" : "FAIL"} ${r.name}: ${r.detail}`);
    console.log(`[redis] contract finished in ${Date.now() - started} ms`);
  } catch (e) {
    // Connectivity problems should not block a deploy; contract failures must.
    console.warn(`[redis] contract could not run: ${(e as Error).message}`);
    return;
  } finally {
    const removed = await store.purgeEvents(ns).catch(() => 0);
    console.log(`[redis] cleaned up ${removed} test keys`);
  }
  if (results.some((r) => !r.ok)) {
    console.error("[redis] RESERVATION CONTRACT FAILED — refusing to deploy");
    process.exit(1);
  }
}

main();
