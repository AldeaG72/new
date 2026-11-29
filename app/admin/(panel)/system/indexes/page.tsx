import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, DataTable, Stat } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";
import { formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";
type Table = { name: string; rows: number; size: string; seq_scan: number; idx_scan: number };
type Index = { name: string; table_name: string; size: string; scans: number; definition: string };

// Index management: tables, their indexes and how often Postgres uses them.
export default async function AdminIndexes() {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const n = (x: number) => formatNumber(Number(x), locale);
  const { tables, indexes, dbSize } = await withSql(async (sql) => {
    const tables = await sql<Table[]>`
      select relname name, n_live_tup::int rows, pg_size_pretty(pg_total_relation_size(relid)) size,
        coalesce(seq_scan, 0)::int seq_scan, coalesce(idx_scan, 0)::int idx_scan
      from pg_stat_user_tables where schemaname = 'public' order by pg_total_relation_size(relid) desc`;
    const indexes = await sql<Index[]>`
      select s.indexrelname name, s.relname table_name, pg_size_pretty(pg_relation_size(s.indexrelid)) size,
        coalesce(s.idx_scan, 0)::int scans, i.indexdef definition
      from pg_stat_user_indexes s join pg_indexes i on i.schemaname = s.schemaname and i.indexname = s.indexrelname
      where s.schemaname = 'public' order by s.relname, s.indexrelname`;
    const [{ size }] = await sql`select pg_size_pretty(pg_database_size(current_database())) size`;
    return { tables, indexes, dbSize: size as string };
  });
  const unused = indexes.filter((i) => i.scans === 0).length;

  return (
    <AdminPage title={t("items.indexes")} subtitle={tp("indexesIntro")}>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={tp("dbSize")} value={dbSize} accent />
        <Stat label={tp("tablesCount")} value={n(tables.length)} />
        <Stat label={tp("indexesCount")} value={n(indexes.length)} />
        <Stat label={tp("unusedIndexes")} value={n(unused)} hint={tp("unusedHint")} />
      </div>
      <h2 className="mb-3 font-display text-xl font-bold">{tp("tables")}</h2>
      <div className="mb-8">
        <DataTable<Table>
          rows={tables}
          rowKey={(r) => r.name}
          empty={t("common.none")}
          columns={[
            { key: "name", label: t("col.name"), render: (r) => <span className="font-mono">{r.name}</span> },
            { key: "rows", label: tp("rowsCol"), align: "right", render: (r) => n(r.rows) },
            { key: "size", label: tp("sizeCol"), align: "right", render: (r) => r.size },
            { key: "seq", label: tp("seqScans"), align: "right", render: (r) => n(r.seq_scan) },
            { key: "idx", label: tp("idxScans"), align: "right", render: (r) => n(r.idx_scan) },
          ]}
        />
      </div>
      <h2 className="mb-3 font-display text-xl font-bold">{tp("indexesTitle")}</h2>
      <DataTable<Index>
        rows={indexes}
        rowKey={(r) => r.name}
        empty={t("common.none")}
        columns={[
          { key: "name", label: t("col.name"), render: (r) => <span className="font-mono text-xs">{r.name}</span> },
          { key: "table", label: tp("tableCol"), render: (r) => <span className="font-mono text-xs">{r.table_name}</span> },
          { key: "def", label: tp("definition"), render: (r) => <span className="block max-w-md truncate font-mono text-xs text-muted" title={r.definition}>{r.definition.replace(/^CREATE (UNIQUE )?INDEX \S+ ON \S+ USING /, "")}</span> },
          { key: "size", label: tp("sizeCol"), align: "right", render: (r) => r.size },
          { key: "scans", label: tp("idxScans"), align: "right", render: (r) => (r.scans === 0 ? <span className="text-warning">0</span> : n(r.scans)) },
        ]}
      />
    </AdminPage>
  );
}
