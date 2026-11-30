"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BarChart3, ChartLine, ChartPie, Layers } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";

export type ChartType = "bar" | "stacked" | "line" | "pie";
export type ChartPoint = { label: string } & Record<string, number | string>;
export type ChartSeries = { key: string; name: string };

const TYPES: { type: ChartType; icon: typeof BarChart3 }[] = [
  { type: "bar", icon: BarChart3 },
  { type: "stacked", icon: Layers },
  { type: "line", icon: ChartLine },
  { type: "pie", icon: ChartPie },
];
// Grey first; colour only tells series apart. The first series carries the brand accent.
const PALETTE = ["#a6e51f", "#7c8cf8", "#f0a35e", "#4fd1c5", "#e879a6", "#c4b5fd", "#94a3b8", "#fde68a"];
const GRID = "#2a2a2e";
const AXIS = { fill: "#a1a1aa", fontSize: 11 };

/**
 * A chart whose type the admin picks: bar (first series), stacked bar (all series), line (all
 * series) or pie (share of the first series per category). The choice is remembered per chart.
 */
export function ChartSwitch({
  id,
  data,
  series,
  unit,
  defaultType = "bar",
  height = 280,
  highlightMax = false,
  total,
  pie: pieOverride,
}: {
  /** Remembers the chosen type (per report / chart). */
  id: string;
  data: ChartPoint[];
  series: ChartSeries[];
  /** Shown after values in the tooltip, e.g. "RON". */
  unit?: string;
  defaultType?: ChartType;
  height?: number;
  /** Bar chart only: grey bars with the biggest one in the accent colour. */
  highlightMax?: boolean;
  /** A total per category for the plain bar chart (the series are then its breakdown). */
  total?: ChartSeries;
  /** Slices for the pie when they are not "first series per category" (e.g. share per event). */
  pie?: { name: string; value: number }[];
}) {
  const t = useTranslations("charts");
  const [type, setType] = useState<ChartType>(defaultType);
  useEffect(() => {
    const saved = localStorage.getItem(`chart:${id}`) as ChartType | null;
    if (saved && TYPES.some((x) => x.type === saved)) setType(saved);
  }, [id]);
  const choose = (next: ChartType) => {
    setType(next);
    localStorage.setItem(`chart:${id}`, next);
  };

  const fmt = (v: number) => new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 }).format(v);
  const tip = (v: unknown, name: unknown) => [`${fmt(Number(v))}${unit ? ` ${unit}` : ""}`, String(name)];
  const first = total ?? series[0];
  const peak = first ? data.reduce((best, d, i) => (Number(d[first.key]) > Number(data[best]?.[first.key] ?? -Infinity) ? i : best), 0) : -1;

  // Pie: the top 7 categories by the first series, the rest grouped as "Others".
  const pie = (() => {
    if (pieOverride) return pieOverride.filter((d) => d.value > 0);
    if (!first) return [];
    const sorted = [...data].map((d) => ({ name: d.label, value: Number(d[first.key]) || 0 })).filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
    const top = sorted.slice(0, 7);
    const rest = sorted.slice(7).reduce((s, d) => s + d.value, 0);
    return rest > 0 ? [...top, { name: t("others"), value: rest }] : top;
  })();

  return (
    <div>
      <div role="radiogroup" aria-label={t("type")} className="mb-3 inline-flex rounded-full border border-line bg-bg p-0.5">
        {TYPES.map(({ type: ct, icon: Icon }) => (
          <button
            key={ct}
            type="button"
            role="radio"
            aria-checked={type === ct}
            onClick={() => choose(ct)}
            className={cn("hit-44 inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors", type === ct ? "bg-fg text-bg" : "text-muted hover:text-fg")}
          >
            <Icon className="size-4" aria-hidden />
            {t(ct)}
          </button>
        ))}
      </div>
      {data.length === 0 || !first ? (
        <p className="grid place-items-center rounded-card border border-dashed border-line text-sm text-muted" style={{ height }}>
          {t("empty")}
        </p>
      ) : (
        <div style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            {type === "pie" ? (
              <PieChart>
                <Tooltip contentStyle={{ background: "#141416", border: `1px solid ${GRID}`, borderRadius: 12 }} formatter={tip} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Pie data={pie} dataKey="value" nameKey="name" innerRadius="45%" outerRadius="80%" paddingAngle={1} isAnimationActive={false}>
                  {pie.map((d, i) => (
                    <Cell key={d.name} fill={PALETTE[i % PALETTE.length]} stroke="#0a0a0b" />
                  ))}
                </Pie>
              </PieChart>
            ) : type === "line" ? (
              <LineChart data={data}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={AXIS} minTickGap={16} />
                <YAxis tick={AXIS} width={64} tickFormatter={fmt} />
                <Tooltip contentStyle={{ background: "#141416", border: `1px solid ${GRID}`, borderRadius: 12 }} formatter={tip} />
                {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
                {series.map((s, i) => (
                  <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={PALETTE[i % PALETTE.length]} strokeWidth={2} dot={false} isAnimationActive={false} />
                ))}
              </LineChart>
            ) : (
              <BarChart data={data}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={AXIS} minTickGap={16} />
                <YAxis tick={AXIS} width={64} tickFormatter={fmt} />
                <Tooltip cursor={{ fill: "rgba(255,255,255,0.04)" }} contentStyle={{ background: "#141416", border: `1px solid ${GRID}`, borderRadius: 12 }} formatter={tip} />
                {type === "stacked" && series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
                {type === "stacked" ? (
                  series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.name} stackId="a" fill={PALETTE[i % PALETTE.length]} isAnimationActive={false} />)
                ) : (
                  <Bar dataKey={first.key} name={first.name} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                    {data.map((d, i) => (
                      <Cell key={`${d.label}-${i}`} fill={highlightMax ? (i === peak ? PALETTE[0] : "#4a4a52") : PALETTE[0]} />
                    ))}
                  </Bar>
                )}
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
