"use client";

import { useEffect, useState } from "react";

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

/** "02:14:33" (or "3d 04:10:09"). Renders server-side first, then ticks every second. */
export function Countdown({ to, onDoneReload = true }: { to: string; onDoneReload?: boolean }) {
  const target = new Date(to).getTime();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (onDoneReload && now >= target) window.location.reload();
  }, [now, target, onDoneReload]);

  const { d, h, m, s } = parts(target - now);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <time dateTime={to} className="tabular-nums" suppressHydrationWarning>
      {d > 0 ? `${d}d ` : ""}
      {pad(h)}:{pad(m)}:{pad(s)}
    </time>
  );
}
