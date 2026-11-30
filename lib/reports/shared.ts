// Report model shared by the server (loaders, exports) and the browser (table, filters).
// No server-only imports here: the same filtering runs on screen and in the CSV/XLSX export.

export const REPORT_IDS = ["accounting", "sales", "demographics", "traffic", "daily", "bundles", "instalments", "artists"] as const;
export type ReportId = (typeof REPORT_IDS)[number];
export const isReportId = (v: string): v is ReportId => (REPORT_IDS as readonly string[]).includes(v);

/**
 * text / enum: compared as text · number / percent: plain numbers · money: integer minor units
 * (cents), shown and exported in major units · date / datetime: ISO strings · action: a row button.
 */
export type ColType = "text" | "enum" | "number" | "percent" | "money" | "date" | "datetime" | "action";

export type Column = {
  key: string;
  label: string;
  type: ColType;
  /** money: the row field holding the ISO currency code. */
  currencyKey?: string;
  /** enum: raw value → label shown (and used by the select filter). */
  enumLabels?: Record<string, string>;
  /** Shown by default but left out of totals (e.g. a unit price). */
  noTotal?: boolean;
};

export type Cell = string | number | null;
export type Row = Record<string, Cell>;
export type Filters = Record<string, string>;
export type Sort = { key: string; dir: "asc" | "desc" } | null;

export type ReportData = {
  id: ReportId;
  title: string;
  description: string;
  columns: Column[];
  rows: Row[];
  summary: { label: string; value: string; accent?: boolean }[];
  generatedAt: string;
  /** The column holding the event name (for the event picker). */
  eventKey?: string;
  /** The date column the period applies to; none = the report is a snapshot (no period). */
  periodKey?: string;
  chart?: ChartSpec;
  /** Filters set when the report opens (e.g. demographics starts on age). */
  initialFilters?: Filters;
};

const intl = (locale: string) => (locale === "ro" ? "ro-RO" : "en-GB");
const TZ = "Europe/Bucharest";

export function formatCell(col: Column, row: Row, locale: string): string {
  const v = row[col.key];
  if (v === null || v === undefined || v === "") return "";
  switch (col.type) {
    case "money": {
      const currency = String((col.currencyKey && row[col.currencyKey]) || "RON");
      return new Intl.NumberFormat(intl(locale), { style: "currency", currency, minimumFractionDigits: 2 }).format(Number(v) / 100);
    }
    case "number":
      return new Intl.NumberFormat(intl(locale)).format(Number(v));
    case "percent":
      return new Intl.NumberFormat(intl(locale), { maximumFractionDigits: 1 }).format(Number(v)) + "%";
    case "date":
      return new Intl.DateTimeFormat(intl(locale), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: TZ }).format(new Date(String(v)));
    case "datetime":
      return new Intl.DateTimeFormat(intl(locale), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(String(v)));
    case "enum":
      return col.enumLabels?.[String(v)] ?? String(v);
    default:
      return String(v);
  }
}

/** Case- and diacritic-insensitive text ("Grădina" matches "gradina"). */
export const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const NUM_TYPES: ColType[] = ["number", "percent", "money"];

/** The number a numeric filter compares against (money in major units, as people type it). */
const numericValue = (col: Column, v: Cell) => (v === null ? null : col.type === "money" ? Number(v) / 100 : Number(v));

/**
 * One filter per column. Text columns: "contains" (every word). Enum columns: exact value.
 * Number / money / percent: ">100", "<=50", "10-20", "=3", or plain text contained in the cell.
 */
export function matches(col: Column, row: Row, filter: string, locale: string): boolean {
  const f = filter.trim();
  if (!f) return true;
  const v = row[col.key];
  if (col.type === "enum") return String(v ?? "") === f;
  if (NUM_TYPES.includes(col.type)) {
    const n = numericValue(col, v);
    const num = (s: string) => Number(s.replace(",", "."));
    let m = f.match(/^(<=|>=|<|>|=)\s*(-?[\d.,]+)$/);
    if (m && n !== null) {
      const x = num(m[2]);
      return m[1] === "<" ? n < x : m[1] === ">" ? n > x : m[1] === "<=" ? n <= x : m[1] === ">=" ? n >= x : n === x;
    }
    m = f.match(/^(-?[\d.,]+)\s*-\s*(-?[\d.,]+)$/);
    if (m && n !== null) return n >= num(m[1]) && n <= num(m[2]);
  }
  const text = fold(formatCell(col, row, locale) + " " + String(v ?? ""));
  return fold(f).split(/\s+/).filter(Boolean).every((w) => text.includes(w));
}

export function applyFilters(rows: Row[], columns: Column[], filters: Filters, sort: Sort, locale: string): Row[] {
  const active = columns.filter((c) => filters[c.key]?.trim());
  let out = active.length ? rows.filter((r) => active.every((c) => matches(c, r, filters[c.key], locale))) : rows.slice();
  if (sort) {
    const col = columns.find((c) => c.key === sort.key);
    if (col) {
      const dir = sort.dir === "asc" ? 1 : -1;
      const numeric = NUM_TYPES.includes(col.type);
      out = out.sort((a, b) => {
        const x = a[col.key];
        const y = b[col.key];
        if (x === null || x === "") return 1;
        if (y === null || y === "") return -1;
        return (numeric ? Number(x) - Number(y) : String(x).localeCompare(String(y), locale)) * dir;
      });
    }
  }
  return out;
}

/** Totals of the money / number columns for the rows shown; money is totalled per currency. */
export function totals(rows: Row[], columns: Column[]) {
  const out: Record<string, { byCurrency?: Record<string, number>; sum?: number }> = {};
  for (const c of columns) {
    if (c.noTotal || !["money", "number"].includes(c.type)) continue;
    if (c.type === "money") {
      const by: Record<string, number> = {};
      for (const r of rows) {
        if (r[c.key] === null) continue;
        const cur = String((c.currencyKey && r[c.currencyKey]) || "RON");
        by[cur] = (by[cur] ?? 0) + Number(r[c.key]);
      }
      out[c.key] = { byCurrency: by };
    } else {
      out[c.key] = { sum: rows.reduce((s, r) => s + (r[c.key] === null ? 0 : Number(r[c.key])), 0) };
    }
  }
  return out;
}

// ───────── Event / period selection and the chart above each report ─────────

/** Which column names the event, which date the period applies to, and what the chart shows. */
export type ChartSpec = {
  /** Rows are grouped by this column (event, day, status…). */
  category: string;
  /** The breakdown (stacked / line / pie); money is shown in RON (EUR converted). */
  series: { key: string; label: string }[];
  /** The plain bar shows this total per category (defaults to the first series). */
  total?: { key: string; label: string };
  /** Money series: summed in RON major units; otherwise plain numbers. */
  money: boolean;
  /** Category labels are dates: sort them in time order instead of by size. */
  chronological?: boolean;
  /** Keep categories in the order the rows bring them (e.g. arrival slots). */
  keepOrder?: boolean;
};

/** Demo exchange rate for totals across currencies (shown on screen wherever it is used). */
export const EUR_TO_RON = 5.4;
/** Bucharest calendar date of an ISO timestamp (or the date itself). */
export const localDate = (v: string) => (v.length === 10 ? v : new Date(v).toLocaleDateString("sv-SE", { timeZone: "Europe/Bucharest" }));

/** Keep the rows of the chosen events (by name) and whose date falls in the period. */
export function selectRows(rows: Row[], opts: { eventKey?: string; periodKey?: string; events: string[]; from: string | null; to: string | null }) {
  const events = new Set(opts.events);
  return rows.filter((r) => {
    if (opts.eventKey && events.size && !events.has(String(r[opts.eventKey] ?? ""))) return false;
    if (opts.periodKey && (opts.from || opts.to)) {
      const v = r[opts.periodKey];
      if (!v) return false;
      const d = localDate(String(v));
      if (opts.from && d < opts.from) return false;
      if (opts.to && d > opts.to) return false;
    }
    return true;
  });
}

/** Rows grouped by the chart's category, series summed (money in RON), biggest first (or by date). */
export function chartData(rows: Row[], spec: ChartSpec, columns: Column[], locale: string, limit = 24) {
  const catCol = columns.find((c) => c.key === spec.category);
  const keys = [...new Set([...(spec.total ? [spec.total.key] : []), ...spec.series.map((s) => s.key)])];
  const groups = new Map<string, Record<string, number>>();
  for (const r of rows) {
    const label = catCol ? formatCell(catCol, r, locale) || "—" : String(r[spec.category] ?? "—");
    const g = groups.get(label) ?? Object.fromEntries(keys.map((k) => [k, 0]));
    for (const k of keys) {
      const v = Number(r[k] ?? 0);
      if (!Number.isFinite(v)) continue;
      const col = columns.find((c) => c.key === k);
      const cur = col?.currencyKey ? String(r[col.currencyKey] ?? "RON") : "RON";
      g[k] += spec.money && col?.type === "money" ? (cur === "EUR" ? v * EUR_TO_RON : v) / 100 : v;
    }
    groups.set(label, g);
  }
  const totalKey = spec.total?.key ?? spec.series[0]?.key;
  let out = [...groups.entries()].map(([label, g]) => ({ label, ...Object.fromEntries(Object.entries(g).map(([k, v]) => [k, Math.round(v * 100) / 100])) }));
  if (spec.keepOrder) {
    out = out.slice(0, limit);
  } else if (spec.chronological) {
    const order = new Map(rows.map((r, i) => [catCol ? formatCell(catCol, r, locale) : String(r[spec.category]), localDate(String(r[spec.category] ?? "")) + String(i).padStart(6, "0")]));
    out = out.sort((a, b) => String(order.get(a.label)).localeCompare(String(order.get(b.label)))).slice(-limit);
  } else {
    out = out.sort((a, b) => Number((b as Record<string, unknown>)[totalKey]) - Number((a as Record<string, unknown>)[totalKey])).slice(0, limit);
  }
  return out;
}
