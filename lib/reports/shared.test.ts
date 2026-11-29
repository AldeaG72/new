import { describe, expect, it } from "vitest";
import { applyFilters, formatCell, matches, totals, type Column, type Row } from "./shared";

const cols: Column[] = [
  { key: "event", label: "Event", type: "text" },
  { key: "status", label: "Status", type: "enum", enumLabels: { paid: "Paid", defaulted: "Defaulted" } },
  { key: "paid", label: "Paid", type: "money", currencyKey: "currency" },
  { key: "tickets", label: "Tickets", type: "number" },
  { key: "currency", label: "Currency", type: "enum" },
];
const rows: Row[] = [
  { event: "Grădina Indie", status: "paid", paid: 12900, tickets: 2, currency: "RON" },
  { event: "Bassline Theory", status: "defaulted", paid: 3500, tickets: 1, currency: "EUR" },
  { event: "Rock la Fabrică", status: "paid", paid: 25000, tickets: 4, currency: "RON" },
];

describe("report filters", () => {
  it("text filters ignore case and diacritics and need every word", () => {
    expect(applyFilters(rows, cols, { event: "gradina" }, null, "ro").map((r) => r.event)).toEqual(["Grădina Indie"]);
    expect(applyFilters(rows, cols, { event: "rock fabrica" }, null, "ro")).toHaveLength(1);
    expect(applyFilters(rows, cols, { event: "rock indie" }, null, "ro")).toHaveLength(0);
  });

  it("enum filters match the exact value", () => {
    expect(applyFilters(rows, cols, { status: "paid" }, null, "en")).toHaveLength(2);
    expect(matches(cols[1], rows[1], "defaulted", "en")).toBe(true);
  });

  it("number and money filters take comparisons and ranges (money in major units)", () => {
    expect(applyFilters(rows, cols, { paid: ">100" }, null, "en").map((r) => r.event)).toEqual(["Grădina Indie", "Rock la Fabrică"]);
    expect(applyFilters(rows, cols, { paid: "30-130" }, null, "en")).toHaveLength(2);
    expect(applyFilters(rows, cols, { tickets: "<=2" }, null, "en")).toHaveLength(2);
    expect(applyFilters(rows, cols, { tickets: "=4" }, null, "en")).toHaveLength(1);
  });

  it("sorts numbers numerically and keeps the filter", () => {
    const sorted = applyFilters(rows, cols, { currency: "RON" }, { key: "paid", dir: "desc" }, "en");
    expect(sorted.map((r) => r.paid)).toEqual([25000, 12900]);
  });

  it("totals money per currency", () => {
    expect(totals(rows, cols).paid.byCurrency).toEqual({ RON: 37900, EUR: 3500 });
    expect(totals(rows, cols).tickets.sum).toBe(7);
  });

  it("formats money from minor units with the row's currency", () => {
    expect(formatCell(cols[2], rows[0], "en").replace(/\s/g, " ")).toBe("RON 129.00");
    expect(formatCell(cols[1], rows[1], "en")).toBe("Defaulted");
  });
});
