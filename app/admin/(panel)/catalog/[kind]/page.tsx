import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable, Pill, Tag, btn, input } from "@/components/admin/ui";
import { createArtist, rejectArtistRequest } from "@/lib/admin/actions";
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

  // Artists are created by the platform, on organizers' request.
  const requests =
    kind === "artists"
      ? await withSql((sql) => sql<{ id: string; name: string; note: string | null; org: string | null }[]>`
          select r.id, r.name, r.note, o.name org from public.artist_requests r left join public.organizers o on o.id = r.organizer_id
          where r.status = 'open' order by r.created_at`)
      : [];
  const GENRES = ["techno", "rock", "hip-hop", "indie", "jazz", "pop"];
  const artistForm = (requestId?: string, name?: string) => (
    <form action={createArtist} className="flex flex-wrap items-center gap-2">
      {requestId && <input type="hidden" name="requestId" value={requestId} />}
      <input name="name" defaultValue={name} required minLength={2} maxLength={80} placeholder={tp("artistName")} className={input} />
      {GENRES.map((g) => (
        <label key={g} className="flex items-center gap-1 text-xs text-muted">
          <input type="checkbox" name="genres" value={g} className="accent-[var(--color-accent)]" /> {g}
        </label>
      ))}
      <label className="flex items-center gap-1 text-xs text-muted">
        <input type="checkbox" name="real" className="accent-[var(--color-accent)]" /> {tp("realPerson")}
      </label>
      <button type="submit" className={btn}>{tp("createArtist")}</button>
    </form>
  );

  return (
    <AdminPage title={t(`items.${kind}`)} subtitle={tp("fictional")}>
      {kind === "artists" && (
        <div className="mb-6 space-y-4">
          <div className="rounded-card border border-line bg-surface p-4">{artistForm()}</div>
          {requests.length > 0 && (
            <div className="rounded-card border border-accent/40 bg-accent/5 p-4">
              <h2 className="mb-3 font-display text-lg font-bold">{tp("artistRequests")}</h2>
              <ul className="space-y-3">
                {requests.map((r) => (
                  <li key={r.id} className="space-y-2 border-b border-line pb-3 last:border-0">
                    <p className="text-sm">
                      <span className="font-semibold">{r.name}</span> · {r.org ?? "—"} {r.note && <span className="text-muted">· {r.note}</span>}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {artistForm(r.id, r.name)}
                      <form action={rejectArtistRequest}>
                        <input type="hidden" name="requestId" value={r.id} />
                        <button type="submit" className={btn}>{tp("reject")}</button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <DataTable<Row> rows={rows} rowKey={(r) => r.id} empty={t("common.none")} columns={columns} />
    </AdminPage>
  );
}
