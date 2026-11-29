import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable, Tag } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { redis } from "@/lib/redis";

export const dynamic = "force-dynamic";
type Row = { id: string; display_name: string; role: string; city: string | null; lastSeen: number };

// Online now: anyone who loaded a page in the last 5 minutes (a Redis key per user with a TTL).
export default async function AdminOnline() {
  const { db } = await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const seen = new Map<string, number>();
  if (redis) {
    let cursor = "0";
    do {
      const [next, found] = await redis.scan(cursor, { match: "online:*", count: 500 });
      cursor = String(next);
      if (found.length) {
        const values = await redis.mget<(number | null)[]>(...found);
        found.forEach((k, i) => seen.set(k.slice("online:".length), Number(values[i] ?? 0)));
      }
    } while (cursor !== "0");
  }
  const ids = [...seen.keys()];
  const { data } = ids.length ? await db.from("profiles").select("id, display_name, role, city").in("id", ids) : { data: [] };
  const rows: Row[] = (data ?? []).map((p) => ({ ...p, lastSeen: seen.get(p.id) ?? 0 })).sort((a, b) => b.lastSeen - a.lastSeen);
  return (
    <AdminPage title={t("items.online")} subtitle={tp("online", { count: rows.length })}>
      <DataTable<Row>
        rows={rows}
        rowKey={(r) => r.id}
        empty={tp("nobodyOnline")}
        columns={[
          { key: "name", label: t("col.name"), render: (r) => <span className="inline-flex items-center gap-2"><span className="size-2 animate-pulse rounded-full bg-accent" />{r.display_name}</span> },
          { key: "role", label: t("col.role"), render: (r) => <Tag>{r.role}</Tag> },
          { key: "city", label: t("col.city"), render: (r) => r.city ?? "—" },
          { key: "seen", label: t("col.lastSeen"), render: (r) => new Date(r.lastSeen).toLocaleTimeString(locale === "ro" ? "ro-RO" : "en-GB") },
        ]}
      />
    </AdminPage>
  );
}
