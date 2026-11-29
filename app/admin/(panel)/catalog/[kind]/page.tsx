import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable, Pill, Tag } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";
import { formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";
type Row = Record<string, string | number | boolean | string[] | null> & { id: string };

// Catalog sub-lists: organizers, venues, artists.
export default async function AdminCatalogList({ params }: { params: Promise<{ kind: string }> }) {
  await requireAdmin();
  const { kind } = await params;
  if (!["organizers", "venues", "artists"].includes(kind)) notFound();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const n = (x: unknown) => formatNumber(Number(x), locale);

  const rows = await withSql((sql) =>
    kind === "organizers"
      ? sql<Row[]>`select g.id, g.name, g.slug, g.verified, (select count(*)::int from public.events e where e.organizer_id = g.id) events,
                    (select display_name from public.profiles p where p.id = g.owner_id) owner from public.organizers g order by g.name`
      : kind === "venues"
        ? sql<Row[]>`select v.id, v.name, v.city, v.country, v.capacity, (select count(*)::int from public.events e where e.venue_id = v.id) events from public.venues v order by v.city, v.name`
        : sql<Row[]>`select a.id, a.name, a.genres, (select count(*)::int from public.event_artists ea where ea.artist_id = a.id) events from public.artists a order by a.name`,
  );

  const columns =
    kind === "organizers"
      ? [
          { key: "name", label: t("col.name"), render: (r: Row) => <span className="font-medium">{r.name as string}</span> },
          { key: "owner", label: tp("owner"), render: (r: Row) => (r.owner as string) ?? "—" },
          { key: "events", label: t("col.events"), align: "right" as const, render: (r: Row) => n(r.events) },
          { key: "verified", label: t("col.status"), render: (r: Row) => <Pill value={r.verified ? "active" : "pending"} /> },
        ]
      : kind === "venues"
        ? [
            { key: "name", label: t("col.name"), render: (r: Row) => <span className="font-medium">{r.name as string}</span> },
            { key: "city", label: t("col.city"), render: (r: Row) => `${r.city} · ${r.country}` },
            { key: "capacity", label: t("col.capacity"), align: "right" as const, render: (r: Row) => n(r.capacity) },
            { key: "events", label: t("col.events"), align: "right" as const, render: (r: Row) => n(r.events) },
          ]
        : [
            { key: "name", label: t("col.name"), render: (r: Row) => <span className="font-medium">{r.name as string}</span> },
            { key: "genres", label: t("col.genres"), render: (r: Row) => <span className="flex gap-1">{(r.genres as string[]).map((g) => <Tag key={g}>{g}</Tag>)}</span> },
            { key: "events", label: t("col.events"), align: "right" as const, render: (r: Row) => n(r.events) },
          ];

  return (
    <AdminPage title={t(`items.${kind}`)} subtitle={tp("fictional")}>
      <DataTable<Row> rows={rows} rowKey={(r) => r.id} empty={t("common.none")} columns={columns} />
    </AdminPage>
  );
}
