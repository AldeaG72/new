// Period choices shared by the admin pages (server) and the picker (browser).

export type Period = { preset: "7" | "30" | "90" | "all" | "custom"; from: string | null; to: string | null };
export type Selection = { events: string[]; period: Period };
export const PRESETS: Period["preset"][] = ["7", "30", "90", "all", "custom"];

/** Bucharest calendar date (YYYY-MM-DD) n days before today. */
export function daysAgo(n: number, now = Date.now()) {
  return new Date(now - n * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Bucharest" });
}

/** The concrete from/to dates a period stands for (null = open-ended). */
export function periodRange(p: Period, now = Date.now()): { from: string | null; to: string | null } {
  if (p.preset === "custom") return { from: p.from, to: p.to };
  if (p.preset === "all") return { from: null, to: null };
  return { from: daysAgo(Number(p.preset) - 1, now), to: daysAgo(0, now) };
}

/** The same number of days right before the period (for comparisons); null when open-ended. */
export function previousRange(from: string | null, to: string | null) {
  if (!from || !to) return null;
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  const days = Math.round((b - a) / 86_400_000) + 1;
  const d = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { from: d(a - days * 86_400_000), to: d(a - 86_400_000), days };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads ?events=…&period=…&from=…&to=… safely (unknown values fall back to the last 7 days). */
export function parseSelection(sp: Record<string, string | string[] | undefined>): Selection {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : sp[k]) as string | undefined;
  const events = (one("events") ?? "").split(",").filter((x) => UUID.test(x)).slice(0, 50);
  const preset = (PRESETS as string[]).includes(one("period") ?? "") ? (one("period") as Period["preset"]) : "7";
  if (preset === "custom") {
    const from = DATE.test(one("from") ?? "") ? one("from")! : daysAgo(29);
    const to = DATE.test(one("to") ?? "") ? one("to")! : daysAgo(0);
    return { events, period: { preset, from: from <= to ? from : to, to: from <= to ? to : from } };
  }
  return { events, period: { preset, ...periodRange({ preset, from: null, to: null }) } };
}
