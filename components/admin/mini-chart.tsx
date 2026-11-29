"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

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
