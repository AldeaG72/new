import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { getLocale } from "next-intl/server";
import { loadReport } from "@/lib/reports/load";
import { applyFilters, formatCell, isReportId, selectRows, type Column, type Filters, type Row, type Sort } from "@/lib/reports/shared";
import { getViewer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/admin/reports/{id}?format=csv|xlsx&f={json filters}&s=key:asc
 * Exports exactly the rows the admin sees on screen (same filters, same order). Admin only.
 */
export async function GET(request: Request, { params }: { params: Promise<{ report: string }> }) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { report } = await params;
  if (!isReportId(report)) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  let filters: Filters = {};
  try {
    const raw = JSON.parse(url.searchParams.get("f") ?? "{}");
    if (raw && typeof raw === "object") filters = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, String(v).slice(0, 100)]));
  } catch {
    filters = {};
  }
  const [sk, sd] = (url.searchParams.get("s") ?? "").split(":");
  const sort: Sort = sk ? { key: sk, dir: sd === "desc" ? "desc" : "asc" } : null;

  const locale = await getLocale();
  const data = await loadReport(report, locale);
  const columns = data.columns.filter((c) => c.type !== "action");
  // The event / period selection first, then the column filters (as on screen).
  let events: string[] = [];
  try {
    const raw = JSON.parse(url.searchParams.get("ev") ?? "[]");
    if (Array.isArray(raw)) events = raw.filter((x) => typeof x === "string").slice(0, 100);
  } catch {
    events = [];
  }
  const day = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get(k) ?? "") ? url.searchParams.get(k) : null);
  const picked = selectRows(data.rows, { eventKey: data.eventKey, periodKey: data.periodKey, events, from: day("from"), to: day("to") });
  const rows = applyFilters(picked, columns, filters, sort, locale);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const name = `biletzel-${report}-${stamp}.${format}`;

  if (format === "csv") {
    const body = "﻿" + [columns.map((c) => csv(c.label)).join(","), ...rows.map((r) => columns.map((c) => csv(plain(c, r, locale))).join(","))].join("\r\n");
    return new NextResponse(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "biletzel";
  wb.created = new Date();
  const ws = wb.addWorksheet(data.title.slice(0, 31).replace(/[\\/?*[\]:]/g, " "), { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map((c) => ({ header: c.label, key: c.key, width: Math.min(42, Math.max(12, c.label.length + 4)) }));
  for (const r of rows) ws.addRow(Object.fromEntries(columns.map((c) => [c.key, xlsxValue(c, r, locale)])));
  columns.forEach((c, i) => {
    const column = ws.getColumn(i + 1);
    if (c.type === "money") column.numFmt = "#,##0.00";
    else if (c.type === "percent") column.numFmt = '0.0"%"';
    else if (c.type === "number") column.numFmt = "#,##0";
    else if (c.type === "date") column.numFmt = "dd.mm.yyyy";
    else if (c.type === "datetime") column.numFmt = "dd.mm.yyyy hh:mm";
  });
  ws.getRow(1).font = { bold: true };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}

/** Spreadsheet cell: real numbers and dates (local Bucharest time), labels for fixed values. */
function xlsxValue(c: Column, r: Row, locale: string) {
  const v = r[c.key];
  if (v === null || v === undefined || v === "") return null;
  if (c.type === "money") return Number(v) / 100;
  if (c.type === "number" || c.type === "percent") return Number(v);
  if (c.type === "date" || c.type === "datetime") return localDate(String(v));
  return formatCell(c, r, locale);
}

/** CSV cell: numbers with a dot, dates as YYYY-MM-DD HH:mm (Bucharest), labels for fixed values. */
function plain(c: Column, r: Row, locale: string) {
  const v = r[c.key];
  if (v === null || v === undefined) return "";
  if (c.type === "money") return (Number(v) / 100).toFixed(2);
  if (c.type === "number" || c.type === "percent") return String(v);
  if (c.type === "date" || c.type === "datetime") {
    const d = localDate(String(v));
    const s = d.toISOString();
    return c.type === "date" ? s.slice(0, 10) : `${s.slice(0, 10)} ${s.slice(11, 16)}`;
  }
  return formatCell(c, r, locale);
}

/** A Date whose UTC fields read as Bucharest wall-clock time (what Excel shows as-is). */
function localDate(isoString: string) {
  const d = new Date(isoString);
  if (isoString.length === 10) return new Date(`${isoString}T00:00:00Z`);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return new Date(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
}

// Audit 2026-12-01, finding 7: text that starts like a formula (=, +, -, @, tab, CR) would run
// as one when the CSV is opened in Excel; it gets a leading apostrophe. Plain numbers stay numbers.
const defuse = (s: string) => (/^[=+\-@\t\r]/.test(s) && !/^[-+]?\d+(\.\d+)?$/.test(s) ? `'${s}` : s);
const csv = (raw: string) => {
  const s = defuse(raw);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
