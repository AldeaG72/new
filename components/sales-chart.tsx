"use client";

import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const COLORS = ["#a6e51f", "#3dd6ff", "#ffb547", "#f472b6", "#a78bfa", "#34d399"];

/** D2 — tickets sold per day, stacked by ticket type. */
export function SalesChart({ series, types }: { series: Record<string, number | string>[]; types: { id: string; name: string }[] }) {
  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={series}>
          <CartesianGrid stroke="#2a2a2e" vertical={false} />
          <XAxis dataKey="day" tick={{ fill: "#a1a1aa", fontSize: 11 }} tickFormatter={(d: string) => d.slice(5)} minTickGap={20} />
          <YAxis tick={{ fill: "#a1a1aa", fontSize: 11 }} width={44} />
          <Tooltip contentStyle={{ background: "#141416", border: "1px solid #2a2a2e" }} />
          <Legend />
          {types.map((t, i) => (
            <Area key={t.id} type="monotone" dataKey={t.id} name={t.name} stackId="1" stroke={COLORS[i % COLORS.length]} fill={COLORS[i % COLORS.length]} fillOpacity={0.35} isAnimationActive={false} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
