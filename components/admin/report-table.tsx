"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ChevronsUpDown, Download, FilterX, Loader2 } from "lucide-react";
import { ChartSwitch } from "@/components/admin/chart-switch";
import { EventPeriodPicker, type PickerEvent } from "@/components/admin/event-period-picker";
import { periodRange, type Selection } from "@/lib/admin/period";
import { chargeInstalmentNow } from "@/lib/admin/report-actions";
import { applyFilters, chartData, formatCell, selectRows, totals, type ChartSpec, type Column, type Filters, type Row, type Sort } from "@/lib/reports/shared";
import { cn } from "@/lib/utils";

const PAGE = 200;
const NUMERIC = new Set(["number", "money", "percent"]);

/**
 * A report table: every column header has its own search / filter (a select for fixed values,
 * a text box for the rest; numbers also take ">100" or "10-50"), headers sort, totals follow the
 * rows shown, and the export downloads exactly what is filtered (CSV or XLSX).
 */
export function ReportTable({
  reportId,
  columns,
  rows,
  eventKey,
  periodKey,
  chart,
  initialFilters,
}: {
  reportId: string;
  columns: Column[];
  rows: Row[];
  eventKey?: string;
  periodKey?: string;
  chart?: ChartSpec;
  initialFilters?: Filters;
}) {
  const t = useTranslations("reports.ui");
  const tc = useTranslations("charts");
  const locale = useLocale();
  const [filters, setFilters] = useState<Filters>(initialFilters ?? {});
  const [sort, setSort] = useState<Sort>(null);
  const [limit, setLimit] = useState(PAGE);
  // One or several events and a period, on top of the column filters (the export follows both).
  const [sel, setSel] = useState<Selection>({ events: [], period: { preset: "all", from: null, to: null } });

  const events = useMemo<PickerEvent[]>(() => {
    if (!eventKey) return [];
    const seen = new Map<string, PickerEvent>();
    for (const r of rows) {
      const name = String(r[eventKey] ?? "");
      if (name && !seen.has(name)) seen.set(name, { id: name, title: name, startsAt: String(r.starts_at ?? r[periodKey ?? ""] ?? new Date().toISOString()), city: (r.city as string) ?? null });
    }
    return [...seen.values()].sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  }, [rows, eventKey, periodKey]);
  const range = periodRange(sel.period);
  const selected = useMemo(
    () => selectRows(rows, { eventKey, periodKey, events: sel.events, from: range.from, to: range.to }),
    [rows, eventKey, periodKey, sel.events, range.from, range.to],
  );
  const shown = useMemo(() => applyFilters(selected, columns, filters, sort, locale), [selected, columns, filters, sort, locale]);
  const points = useMemo(() => (chart ? chartData(shown, chart, columns, locale) : []), [shown, chart, columns, locale]);
  const sums = useMemo(() => totals(shown, columns), [shown, columns]);
  const options = useMemo(() => {
    const o: Record<string, string[]> = {};
    for (const c of columns) if (c.type === "enum") o[c.key] = [...new Set(rows.map((r) => String(r[c.key] ?? "")).filter(Boolean))].sort();
    return o;
  }, [rows, columns]);
  const active = Object.values(filters).some((v) => v.trim());

  const exportHref = (format: "csv" | "xlsx") => {
    const q = new URLSearchParams({ format });
    if (active) q.set("f", JSON.stringify(Object.fromEntries(Object.entries(filters).filter(([, v]) => v.trim()))));
    if (sort) q.set("s", `${sort.key}:${sort.dir}`);
    if (sel.events.length) q.set("ev", JSON.stringify(sel.events));
    if (range.from) q.set("from", range.from);
    if (range.to) q.set("to", range.to);
    return `/api/admin/reports/${reportId}?${q}`;
  };
  const cycleSort = (key: string) =>
    setSort((s) => (s?.key !== key ? { key, dir: "asc" } : s.dir === "asc" ? { key, dir: "desc" } : null));
  const fmtTotal = (c: Column) => {
    const s = sums[c.key];
    if (!s) return "";
    if (s.byCurrency)
      return Object.entries(s.byCurrency)
        .map(([cur, cents]) => formatCell({ ...c, currencyKey: "_c" }, { [c.key]: cents, _c: cur }, locale))
        .join(" · ");
    return formatCell(c, { [c.key]: s.sum ?? 0 }, locale);
  };

  return (
    <section>
      {eventKey && (
        <div className="mb-4">
          <EventPeriodPicker events={events} value={sel} onChange={setSel} hidePeriod={!periodKey} />
        </div>
      )}
      {chart && (
        <div className="mb-5 rounded-card border border-line bg-surface p-5">
          <ChartSwitch
            id={`report:${reportId}`}
            data={points}
            series={chart.series.map((x) => ({ key: x.key, name: x.label }))}
            total={chart.total ? { key: chart.total.key, name: chart.total.label } : undefined}
            unit={chart.money ? "RON" : undefined}
            highlightMax={!chart.chronological && !chart.keepOrder}
          />
          <p className="mt-2 text-xs text-muted">{chart.money ? tc("followsFiltersMoney") : tc("followsFilters")}</p>
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted" aria-live="polite">
          {t("rows", { shown: shown.length.toLocaleString(locale), total: rows.length.toLocaleString(locale) })}
          {(active || sel.events.length > 0 || sel.period.preset !== "all") && (
            <button
              type="button"
              onClick={() => {
                setFilters({});
                setSel({ events: [], period: { preset: "all", from: null, to: null } });
              }}
              className="ml-3 inline-flex items-center gap-1 font-semibold text-accent hover:underline"
            >
              <FilterX className="size-4" aria-hidden /> {t("clearFilters")}
            </button>
          )}
        </p>
        <div className="flex gap-2">
          {(["xlsx", "csv"] as const).map((f) => (
            <a key={f} href={exportHref(f)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-semibold hover:border-accent">
              <Download className="size-4" aria-hidden /> {f === "xlsx" ? t("exportXlsx") : t("exportCsv")}
            </a>
          ))}
        </div>
      </div>

      <div className="max-h-[72vh] overflow-auto rounded-card border border-line">
        <table className="w-full min-w-max border-separate border-spacing-0 text-left text-sm">
          <thead className="sticky top-0 z-10 bg-surface">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn("border-b border-line px-3 pt-3 pb-1.5 font-semibold", NUMERIC.has(c.type) && "text-right")}>
                  {c.type === "action" ? (
                    c.label
                  ) : (
                    <button
                      type="button"
                      onClick={() => cycleSort(c.key)}
                      aria-label={t("sortBy", { label: c.label })}
                      className={cn("inline-flex items-center gap-1 whitespace-nowrap hover:text-accent", NUMERIC.has(c.type) && "flex-row-reverse")}
                    >
                      {c.label}
                      {sort?.key === c.key ? (
                        sort.dir === "asc" ? <ArrowUp className="size-3.5 text-accent" aria-hidden /> : <ArrowDown className="size-3.5 text-accent" aria-hidden />
                      ) : (
                        <ChevronsUpDown className="size-3.5 text-muted" aria-hidden />
                      )}
                    </button>
                  )}
                </th>
              ))}
            </tr>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className="border-b border-line px-2 pb-2 font-normal">
                  {c.type === "action" ? null : c.type === "enum" ? (
                    <select
                      aria-label={t("filterFor", { label: c.label })}
                      value={filters[c.key] ?? ""}
                      onChange={(e) => {
                        setFilters((f) => ({ ...f, [c.key]: e.target.value }));
                        setLimit(PAGE);
                      }}
                      className={cn("min-h-9 w-full min-w-28 rounded-lg border bg-bg px-2 text-xs", filters[c.key] ? "border-accent" : "border-line")}
                    >
                      <option value="">{t("all")}</option>
                      {options[c.key]?.map((v) => (
                        <option key={v} value={v}>
                          {c.enumLabels?.[v] ?? v}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="search"
                      aria-label={t("filterFor", { label: c.label })}
                      placeholder={NUMERIC.has(c.type) ? t("numberHint") : t("filter")}
                      value={filters[c.key] ?? ""}
                      onChange={(e) => {
                        setFilters((f) => ({ ...f, [c.key]: e.target.value }));
                        setLimit(PAGE);
                      }}
                      className={cn("min-h-9 w-full min-w-24 rounded-lg border bg-bg px-2 text-xs placeholder:text-muted/70", filters[c.key] ? "border-accent" : "border-line", NUMERIC.has(c.type) && "text-right")}
                    />
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, limit).map((r, i) => (
              <tr key={i} className="hover:bg-surface/60">
                {columns.map((c) => (
                  <td key={c.key} className={cn("whitespace-nowrap border-b border-line/60 px-3 py-2", NUMERIC.has(c.type) && "text-right tabular-nums")}>
                    {c.type === "action" ? r[c.key] ? <ChargeButton planId={String(r[c.key])} /> : null : <CellView col={c} row={r} locale={locale} />}
                  </td>
                ))}
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-3 py-10 text-center text-muted">
                  —
                </td>
              </tr>
            )}
          </tbody>
          {shown.length > 0 && Object.keys(sums).length > 0 && (
            <tfoot className="sticky bottom-0 bg-surface font-semibold">
              <tr>
                {columns.map((c, i) => (
                  <td key={c.key} className={cn("whitespace-nowrap border-t border-line px-3 py-2", NUMERIC.has(c.type) && "text-right tabular-nums")}>
                    {i === 0 ? t("total") : fmtTotal(c)}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {shown.length > limit && (
        <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="mt-3 min-h-10 rounded-full border border-line px-5 text-sm font-semibold hover:border-accent">
          {t("showMore", { count: Math.min(PAGE, shown.length - limit) })}
        </button>
      )}
    </section>
  );
}

const TONE: Record<string, string> = {
  paid: "bg-accent/15 text-accent", completed: "bg-accent/15 text-accent", available: "bg-accent/15 text-accent", valid: "bg-accent/15 text-accent",
  now: "bg-accent/15 text-accent", active: "bg-warning/15 text-warning", instalments_open: "bg-warning/15 text-warning", held: "bg-warning/15 text-warning",
  behind: "bg-danger/15 text-danger", defaulted: "bg-danger/15 text-danger", refunded: "bg-danger/15 text-danger", cancelled: "bg-danger/15 text-danger",
  void: "bg-danger/15 text-danger",
};

function CellView({ col, row, locale }: { col: Column; row: Row; locale: string }) {
  const text = formatCell(col, row, locale);
  if (col.type === "enum" && col.enumLabels && TONE[String(row[col.key])])
    return <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", TONE[String(row[col.key])])}>{text}</span>;
  return <>{text}</>;
}

function ChargeButton({ planId }: { planId: string }) {
  const t = useTranslations("reports.ui");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await chargeInstalmentNow(planId);
            setResult(r.ok ? t("charged") : `${t("chargeFailed")}: ${r.error ?? ""}`);
            router.refresh();
          })
        }
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-accent/60 px-3 text-xs font-semibold text-accent hover:bg-accent/10 disabled:opacity-60"
      >
        {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
        {pending ? t("charging") : t("chargeNow")}
      </button>
      {result && <span className="max-w-56 truncate text-xs text-muted" title={result}>{result}</span>}
    </span>
  );
}
