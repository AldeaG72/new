// Report model shared by the server (loaders, exports) and the browser (table, filters).
// No server-only imports here: the same filtering runs on screen and in the CSV/XLSX export.

export const REPORT_IDS = ["accounting", "sales", "demographics", "traffic", "daily", "bundles", "instalments"] as const;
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
