// Runs during `npm run build`. On Vercel *production* builds only, it:
//   1. applies new migrations (and re-applies the generated seed function when it changes),
//   2. seeds the demo when it is missing or when the seed function changed,
//   3. prints data + RLS checks to the build log.
// Preview and local builds skip it, so they can never touch the production database.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connect, demoSeeded, migrate, purgeLaunchState, resetDemo, verify } from "../../lib/db/ops.mjs";

const env = process.env.VERCEL_ENV;
if (env !== "production") {
  console.log(`[db] skipped (VERCEL_ENV=${env ?? "local"})`);
  process.exit(0);
}

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../supabase/migrations");
const sql = connect();
try {
  const m = await migrate(sql, dir);
  console.log("[db] migrations", JSON.stringify(m));
  const seedChanged = [...m.applied, ...m.reapplied].some((f) => f.includes("seed"));
  if (seedChanged || !(await demoSeeded(sql))) {
    console.log("[db] seed", JSON.stringify(await resetDemo(sql)));
    console.log("[db] redis launch state purged:", await purgeLaunchState());
  } else {
    console.log("[db] seed unchanged, demo present");
  }
  for (const [k, v] of Object.entries(await verify(sql))) console.log(`[db] verify ${k}: ${JSON.stringify(v)}`);
} catch (e) {
  console.error(`[db] FAILED: ${e.message}`);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 2 });
}
