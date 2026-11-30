import Link from "next/link";
import { cn } from "@/lib/utils";

// Small building blocks shared by every admin page (server components).

export function AdminPage({ title, subtitle, actions, children }: { title: string; subtitle?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="px-5 py-8 sm:px-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold">{title}</h1>
          {subtitle && <p className="mt-1 max-w-3xl text-muted">{subtitle}</p>}
        </div>
        {actions}
      </header>
      {children}
    </div>
  );
}

/** A comparison next to a figure; the tone says good or bad (a drop in refunds is good). */
export type Compare = { text: string; tone: "good" | "bad" | "neutral" };
const TONE: Record<Compare["tone"], string> = { good: "text-accent", bad: "text-danger", neutral: "text-muted" };

export function Stat({ label, value, hint, accent, big, compare }: { label: string; value: string; hint?: string; accent?: boolean; big?: boolean; compare?: Compare }) {
  return (
    <div className={cn("rounded-card border border-line bg-surface", big ? "p-5 sm:p-6" : "p-4")}>
      <p className={cn("text-muted", big ? "text-sm font-medium" : "text-xs")}>{label}</p>
      <p className={cn("font-display font-bold tabular-nums", big ? "mt-1 text-5xl sm:text-6xl" : "text-2xl", accent && "text-accent")}>{value}</p>
      {compare && <p className={cn("mt-1 font-medium tabular-nums", big ? "text-base" : "text-xs", TONE[compare.tone])}>{compare.text}</p>}
      {hint && <p className={cn("text-muted", big ? "mt-2 text-sm" : "mt-0.5 text-xs")}>{hint}</p>}
    </div>
  );
}

export type Column<T> = { key: string; label: string; align?: "right"; render: (row: T) => React.ReactNode };

export function DataTable<T>({ columns, rows, rowKey, empty }: { columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string; empty: string }) {
  const [first, ...rest] = columns;
  return (
    <>
      {/* Narrow screens: every row is a card (first column as its title), no sideways scrolling */}
      <div className="space-y-2 lg:hidden">
        {rows.length === 0 ? (
          <p className="rounded-card border border-line px-4 py-8 text-center text-sm text-muted">{empty}</p>
        ) : (
          rows.map((r) => (
            <div key={rowKey(r)} className="rounded-card border border-line bg-surface p-4">
              <div className="text-sm font-medium">{first?.render(r)}</div>
              <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
                {rest.map((c) => (
                  <div key={c.key} className="contents">
                    {c.label ? <dt className="text-xs text-muted">{c.label}</dt> : <dt className="sr-only">{c.key}</dt>}
                    <dd className={cn("min-w-0 break-words", !c.label && "col-span-2", c.align === "right" && "tabular-nums")}>{c.render(r)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))
        )}
      </div>
      <DataTableWide columns={columns} rows={rows} rowKey={rowKey} empty={empty} />
    </>
  );
}

function DataTableWide<T>({ columns, rows, rowKey, empty }: { columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string; empty: string }) {
  return (
    <div className="hidden overflow-x-auto rounded-card border border-line lg:block">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="bg-surface text-xs uppercase tracking-wide text-muted">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={cn("px-4 py-3 font-medium", c.align === "right" && "text-right")}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-muted">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr key={rowKey(r)} className="hover:bg-surface/60">
                {columns.map((c) => (
                  <td key={c.key} className={cn("px-4 py-3 align-middle", c.align === "right" && "text-right tabular-nums")}>
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function SearchBar({ placeholder, q, extra }: { placeholder: string; q?: string; extra?: React.ReactNode }) {
  return (
    <form className="mb-4 flex flex-wrap gap-2">
      <input name="q" defaultValue={q} placeholder={placeholder} className="min-h-11 w-full max-w-sm rounded-xl border border-line bg-bg px-3" />
      {extra}
      <button type="submit" className="min-h-11 rounded-full border border-line px-5 font-medium hover:bg-surface">
        ↵
      </button>
    </form>
  );
}

const PILL: Record<string, string> = {
  paid: "bg-accent/15 text-accent",
  valid: "bg-accent/15 text-accent",
  active: "bg-accent/15 text-accent",
  on_sale: "bg-accent/15 text-accent",
  succeeded: "bg-accent/15 text-accent",
  pending: "bg-warning/15 text-warning",
  published: "bg-warning/15 text-warning",
  requires_payment_method: "bg-warning/15 text-warning",
  refunded: "bg-danger/15 text-danger",
  void: "bg-danger/15 text-danger",
  revoked: "bg-danger/15 text-danger",
  sold_out: "bg-danger/15 text-danger",
  canceled: "bg-danger/15 text-danger",
  suspended: "bg-danger/15 text-danger",
};

export function Pill({ value, label }: { value: string; label?: string }) {
  return <span className={cn("whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold", PILL[value] ?? "bg-surface-2 text-muted")}>{label ?? value.replace(/_/g, " ")}</span>;
}

export function Tag({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full border border-line px-2 py-0.5 text-xs text-muted">{children}</span>;
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-accent underline-offset-4 hover:underline">
      {children}
    </Link>
  );
}

export const btn = "inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-semibold hover:border-accent disabled:opacity-40";
export const input = "min-h-11 rounded-xl border border-line bg-bg px-3";
