import { getLocale, getTranslations } from "next-intl/server";
import { Database, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { AdminPage, DataTable, Stat, TextLink } from "@/components/admin/ui";
import { purgeRedisState, refreshEventsCache, resetDemoData } from "@/lib/admin/actions";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";
import { formatNumber } from "@/lib/format";
import { redis } from "@/lib/redis";

export const dynamic = "force-dynamic";
type Migration = { name: string; checksum: string; applied_at: string };

// Cache management: the cached public feed, the launch engine's Redis state, and the demo data.
export default async function AdminSystem() {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const n = (x: number) => formatNumber(x, locale);

  const prefixes = new Map<string, number>();
  let scanned = 0;
  let capped = false;
  if (redis) {
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(cursor, { count: 1000 });
      cursor = String(next);
      for (const k of keys) {
        const p = k.split(":")[0] || k;
        prefixes.set(p, (prefixes.get(p) ?? 0) + 1);
      }
      scanned += keys.length;
      if (scanned >= 20000) capped = true;
    } while (cursor !== "0" && !capped);
  }
  const prefixRows = [...prefixes.entries()].sort((a, b) => b[1] - a[1]).map(([prefix, count]) => ({ prefix, count }));
  const migrations = await withSql((sql) => sql<Migration[]>`select name, checksum, applied_at from pulse_ops.migrations order by name`).catch(() => [] as Migration[]);

  const actions = [
    { action: refreshEventsCache, icon: RefreshCw, title: tp("cacheEvents"), hint: tp("cacheEventsHint"), danger: false },
    { action: purgeRedisState, icon: Trash2, title: tp("cacheRedis"), hint: tp("cacheRedisHint"), danger: false },
    { action: resetDemoData, icon: RotateCcw, title: tp("cacheReset"), hint: tp("cacheResetHint"), danger: true },
  ];

  return (
    <AdminPage title={t("items.cache")} subtitle={tp("systemIntro")} actions={<TextLink href="/admin/system/indexes">{t("items.indexes")} →</TextLink>}>
      <div className="mb-8 grid gap-3 md:grid-cols-3">
        {actions.map(({ action, icon: Icon, title, hint, danger }) => (
          <form key={title} action={action} className="flex flex-col justify-between gap-3 rounded-card border border-line bg-surface p-4">
            <div>
              <p className="flex items-center gap-2 font-semibold"><Icon className="size-4 text-accent" aria-hidden />{title}</p>
              <p className="mt-1 text-sm text-muted">{hint}</p>
            </div>
            <button
              type="submit"
              className={danger ? "min-h-10 rounded-full border border-danger px-4 text-sm font-semibold text-danger hover:bg-danger/10" : "min-h-10 rounded-full bg-accent px-4 text-sm font-semibold text-accent-fg"}
            >
              {tp("run")}
            </button>
          </form>
        ))}
      </div>

      <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-bold"><Database className="size-5 text-accent" aria-hidden />Redis</h2>
      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={tp("redisKeys")} value={`${n(scanned)}${capped ? "+" : ""}`} />
        <Stat label={tp("redisPrefixes")} value={n(prefixRows.length)} />
      </div>
      <div className="mb-8">
        <DataTable
          rows={prefixRows}
          rowKey={(r) => r.prefix}
          empty={redis ? t("common.none") : tp("noRedis")}
          columns={[
            { key: "prefix", label: tp("prefix"), render: (r) => <span className="font-mono">{r.prefix}:*</span> },
            { key: "count", label: tp("keys"), align: "right", render: (r) => n(r.count) },
          ]}
        />
      </div>

      <h2 className="mb-3 font-display text-xl font-bold">{tp("migrations")}</h2>
      <DataTable<Migration>
        rows={migrations}
        rowKey={(r) => r.name}
        empty={t("common.none")}
        columns={[
          { key: "name", label: t("col.name"), render: (r) => <span className="font-mono">{r.name}</span> },
          { key: "checksum", label: "SHA-256", render: (r) => <span className="font-mono text-xs text-muted">{r.checksum.slice(0, 16)}…</span> },
          { key: "applied", label: tp("appliedAt"), render: (r) => new Date(r.applied_at).toLocaleString(locale === "ro" ? "ro-RO" : "en-GB") },
        ]}
      />
    </AdminPage>
  );
}
