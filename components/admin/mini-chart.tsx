"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const COLORS = ["#a6e51f", "#3dd6ff", "#ffb547", "#f472b6"];

/** Stacked bar chart for admin reports. */
export function MiniBars({ data, series, xKey = "day", height = 260 }: { data: Record<string, string | number>[]; series: { key: string; name: string }[]; xKey?: string; height?: number }) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid stroke="#2a2a2e" vertical={false} />
          <XAxis dataKey={xKey} tick={{ fill: "#a1a1aa", fontSize: 11 }} tickFormatter={(d: string) => (d.length === 10 ? d.slice(5) : d)} minTickGap={16} />
          <YAxis tick={{ fill: "#a1a1aa", fontSize: 11 }} width={60} />
          <Tooltip contentStyle={{ background: "#141416", border: "1px solid #2a2a2e" }} />
          <Legend />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} stackId="a" fill={COLORS[i % COLORS.length]} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

type Day = { day: string } & Record<string, number | string>;

/**
 * One series in grey with only the best day in the accent colour: the chart answers "which day
 * sold most", and its title says it. The tooltip still shows the breakdown per channel.
 */
export function PeakBars({ data, valueKey, label, breakdown = [], height = 240 }: { data: Day[]; valueKey: string; label: string; breakdown?: { key: string; name: string }[]; height?: number }) {
  const peak = data.reduce((best, d, i) => (Number(d[valueKey]) > Number(data[best]?.[valueKey] ?? -1) ? i : best), 0);
  const fmt = (v: number) => new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 }).format(v);
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid stroke="#2a2a2e" vertical={false} />
          <XAxis dataKey="day" tick={{ fill: "#a1a1aa", fontSize: 11 }} tickFormatter={(d: string) => (d.length === 10 ? d.slice(5) : d)} minTickGap={16} />
          <YAxis tick={{ fill: "#a1a1aa", fontSize: 11 }} width={60} tickFormatter={fmt} />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            contentStyle={{ background: "#141416", border: "1px solid #2a2a2e", borderRadius: 12 }}
            formatter={(v) => [`${fmt(Number(v))} RON`, label]}
            labelFormatter={(d, p) => {
              const row = p?.[0]?.payload as Day | undefined;
              return row ? `${d} · ${breakdown.map((b) => `${b.name} ${fmt(Number(row[b.key]))}`).join(" · ")}` : String(d);
            }}
          />
          <Bar dataKey={valueKey} name={label} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((d, i) => (
              <Cell key={d.day} fill={i === peak ? "#a6e51f" : "#4a4a52"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
