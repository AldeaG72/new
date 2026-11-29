"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AnimatePresence, motion } from "framer-motion";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CircleAlert, FlaskConical, Pause, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { DEFAULT_PARAMS, type SimLog, type SimParams, type SimPoint, type SimSnapshot } from "@/lib/sim/simulate";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

const SPEEDS = [1, 10, 50];
const C = { lime: "#a6e51f", cyan: "#3dd6ff", orange: "#ffb547", red: "#ff5a5f", grid: "#2a2a2e", muted: "#a1a1aa" };

const clock = (t: number) => {
  const s = 12 * 3600 + t;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600) % 24)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
};
const duration = (t: number) => `${Math.floor(t / 60)}m ${String(t % 60).padStart(2, "0")}s`;

export function ControlRoom({ initial, prefilledTitle }: { initial?: Partial<SimParams>; prefilledTitle?: string }) {
  const t = useTranslations("control");
  const locale = useLocale();
  const n = (x: number) => formatNumber(x, locale);
  const [params, setParams] = useState<SimParams>({ ...DEFAULT_PARAMS, ...initial });
  const [speed, setSpeed] = useState(10);
  const [running, setRunning] = useState(false);
  const [snap, setSnap] = useState<SimSnapshot | null>(null);
  const [series, setSeries] = useState<SimPoint[]>([]);
  const [logs, setLogs] = useState<SimLog[]>([]);
  const worker = useRef<Worker | null>(null);

  useEffect(() => {
    const w = new Worker(new URL("../workers/simulator.worker.ts", import.meta.url));
    w.onmessage = (e: MessageEvent<{ type: string; snapshot: SimSnapshot }>) => {
      const s = e.data.snapshot;
      setSnap(s);
      if (s.series.length) setSeries((prev) => [...prev, ...s.series]);
      if (s.logs.length) setLogs((prev) => [...s.logs.slice().reverse(), ...prev].slice(0, 80));
      if (s.done) setRunning(false);
    };
    worker.current = w;
    return () => w.terminate();
  }, []);

  const start = () => {
    setSeries([]);
    setLogs([]);
    setSnap(null);
    worker.current?.postMessage({ type: "start", params, speed });
    setRunning(true);
  };
  const pause = () => {
    worker.current?.postMessage({ type: running ? "pause" : "resume" });
    setRunning(!running);
  };
  const reset = () => {
    worker.current?.postMessage({ type: "reset" });
    setRunning(false);
    setSnap(null);
    setSeries([]);
    setLogs([]);
  };
  const changeSpeed = (s: number) => {
    setSpeed(s);
    worker.current?.postMessage({ type: "speed", speed: s });
  };
  const set = <K extends keyof SimParams>(k: K, v: SimParams[K]) => setParams((p) => ({ ...p, [k]: v }));

  const chartData = useMemo(() => series.map((p) => ({ ...p, time: clock(p.t) })), [series]);
  const started = snap !== null;
  const locked = running || (started && !snap?.done);

  return (
    <div className="space-y-6">
      {/* Always visible (spec C) */}
      <p role="note" className="sticky top-2 z-30 flex items-start gap-2 rounded-card border border-accent/50 bg-bg/90 p-3 text-sm font-semibold backdrop-blur">
        <FlaskConical className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden /> {t("banner")}
      </p>
      {prefilledTitle && <p className="text-sm text-muted">{t("prefilled", { title: prefilledTitle })}</p>}

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        {/* C1 — parameters */}
        <aside className="space-y-4 rounded-card border border-line bg-surface p-5 lg:sticky lg:top-20 lg:self-start">
          <h2 className="font-display text-lg font-bold">{t("params")}</h2>
          <Slider label={t("people")} value={params.people} min={10_000} max={200_000} step={10_000} disabled={locked} onChange={(v) => set("people", v)} fmt={n} />
          <Slider label={t("tickets")} value={params.tickets} min={1_000} max={100_000} step={1_000} disabled={locked} onChange={(v) => set("tickets", v)} fmt={n} />
          <Slider label={t("bots")} value={params.botPct} min={0} max={50} step={5} disabled={locked} onChange={(v) => set("botPct", v)} fmt={(v) => `${v}%`} />
          <Slider label={t("rate")} value={params.ratePerMin} min={500} max={20_000} step={500} disabled={locked} onChange={(v) => set("ratePerMin", v)} fmt={n} />
          <Slider label={t("payFail")} value={params.payFailPct} min={0} max={30} step={1} disabled={locked} onChange={(v) => set("payFailPct", v)} fmt={(v) => `${v}%`} />
          <Slider label={t("hold")} value={params.holdMin} min={3} max={15} step={1} disabled={locked} onChange={(v) => set("holdMin", v)} fmt={(v) => `${v}`} />
          <Slider label={t("capacity")} value={params.capacity} min={500} max={10_000} step={500} disabled={locked} onChange={(v) => set("capacity", v)} fmt={n} />
          <Toggle label={t("queue")} on={params.queueOn} disabled={locked} onChange={(v) => set("queueOn", v)} onText={t("on")} offText={t("off")} />
          <Toggle label={t("antibot")} on={params.antiBotOn} disabled={locked} onChange={(v) => set("antiBotOn", v)} onText={t("on")} offText={t("off")} />
          <div>
            <p className="mb-1.5 text-sm text-muted">{t("speed")}</p>
            <div className="flex gap-2">
              {SPEEDS.map((s) => (
                <button key={s} type="button" onClick={() => changeSpeed(s)} aria-pressed={speed === s} className={cn("min-h-10 flex-1 rounded-full border text-sm font-semibold", speed === s ? "border-fg bg-fg text-bg" : "border-line text-muted")}>
                  {s}×
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2 pt-2">
            <button type="button" onClick={start} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-accent font-semibold text-accent-fg">
              <Play className="size-4" aria-hidden /> {t("start")}
            </button>
            <button type="button" onClick={pause} disabled={!started || snap?.done} aria-label={running ? t("pause") : t("resume")} className="grid size-12 place-items-center rounded-full border border-line disabled:opacity-40">
              {running ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
            </button>
            <button type="button" onClick={reset} aria-label={t("reset")} className="grid size-12 place-items-center rounded-full border border-line">
              <RotateCcw className="size-4" aria-hidden />
            </button>
          </div>
        </aside>

        <main className="min-w-0 space-y-6">
          <AnimatePresence>
            {snap?.siteDown && (
              <motion.p initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="alert" className="flex items-center gap-2 rounded-card bg-danger p-4 font-display text-lg font-bold text-white">
                <CircleAlert className="size-6" aria-hidden /> {t("siteDown")}
              </motion.p>
            )}
          </AnimatePresence>

          {!started && <p className="rounded-card border border-dashed border-line p-8 text-center text-muted">{t("idle")}</p>}

          {snap && (
            <>
              {/* C3 — counters */}
              <div className="flex items-baseline justify-between">
                <p className="text-sm text-muted">{t("clock")}</p>
                <p className="font-display text-3xl font-bold tabular-nums">{clock(snap.t)}</p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                <Stat label={t("inQueue")} value={n(snap.inQueue)} />
                <Stat label={t("admitted")} value={n(snap.admitted)} />
                <Stat label={t("inCheckout")} value={n(snap.inCheckout)} />
                <Stat label={t("sold")} value={`${n(snap.sold)} / ${n(snap.ticketsInitial)}`} accent />
                {snap.stockByWave.map((s, i) => (
                  <Stat key={i} label={t("stockWave", { n: i + 1 })} value={n(s)} dim={s === 0} />
                ))}
                <Stat label={t("botsBlocked")} value={n(snap.botsBlocked)} />
                <Stat label={t("botsPassed")} value={`${n(snap.botsPassed)} · ${t("ticketsToBots")}: ${n(snap.ticketsToBots)}`} small />
                <Stat label={t("payments")} value={`${n(snap.paymentsFailed)} → ${n(snap.paymentsRecovered)}`} />
                <Stat label={t("load")} value={`${snap.loadPct}%`} danger={snap.loadPct > 100} />
                <div className="col-span-2 rounded-card border-2 border-accent bg-accent/10 p-4 sm:col-span-3 xl:col-span-4">
                  <p className="text-sm font-medium">{t("doubleSales")}</p>
                  <p className="font-display text-4xl font-bold text-accent">{snap.doubleSales}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                    <ShieldCheck className="size-3.5" aria-hidden /> {t("invariant")}: {snap.invariantOk ? "✓" : "✗"}
                  </p>
                </div>
              </div>

              {/* C3 — charts */}
              <Chart title={t("chartFlow")}>
                <LineChart data={chartData}>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="time" tick={{ fill: C.muted, fontSize: 11 }} minTickGap={40} />
                  <YAxis tick={{ fill: C.muted, fontSize: 11 }} width={56} tickFormatter={(v) => n(v)} />
                  <Tooltip contentStyle={{ background: "#141416", border: `1px solid ${C.grid}` }} formatter={(v) => n(Number(v ?? 0))} />
                  <Legend />
                  <Line type="monotone" dataKey="inQueue" name={t("inQueue")} stroke={C.cyan} dot={false} strokeWidth={2} isAnimationActive={false} />
                  <Line type="monotone" dataKey="admitted" name={t("admitted")} stroke={C.orange} dot={false} strokeWidth={2} isAnimationActive={false} />
                  <Line type="monotone" dataKey="sold" name={t("sold")} stroke={C.lime} dot={false} strokeWidth={3} isAnimationActive={false} />
                </LineChart>
              </Chart>
              <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
                <Chart title={t("chartLoad")}>
                  <AreaChart data={chartData}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="time" tick={{ fill: C.muted, fontSize: 11 }} minTickGap={40} />
                    <YAxis tick={{ fill: C.muted, fontSize: 11 }} width={56} tickFormatter={(v) => n(v)} />
                    <Tooltip contentStyle={{ background: "#141416", border: `1px solid ${C.grid}` }} formatter={(v) => n(Number(v ?? 0))} />
                    <ReferenceLine y={params.capacity} stroke={C.red} strokeDasharray="6 4" label={{ value: t("capacity"), fill: C.red, fontSize: 11, position: "insideTopRight" }} />
                    <Area type="monotone" dataKey="load" name={t("load")} stroke={C.orange} fill={C.orange} fillOpacity={0.25} isAnimationActive={false} />
                  </AreaChart>
                </Chart>
                <Chart title={t("chartBots")}>
                  <BarChart data={[{ name: t("chartBots"), blocked: snap.botsBlocked, passed: snap.botsPassed }]}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: C.muted, fontSize: 11 }} />
                    <YAxis tick={{ fill: C.muted, fontSize: 11 }} width={56} tickFormatter={(v) => n(v)} />
                    <Tooltip contentStyle={{ background: "#141416", border: `1px solid ${C.grid}` }} formatter={(v) => n(Number(v ?? 0))} />
                    <Legend />
                    <Bar dataKey="blocked" name={t("blocked")} fill={C.lime} isAnimationActive={false} />
                    <Bar dataKey="passed" name={t("passed")} fill={C.red} isAnimationActive={false} />
                  </BarChart>
                </Chart>
              </div>

              {/* C3 — final report */}
              {snap.done && (
                <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="rounded-card border border-accent/50 bg-surface p-6">
                  <h2 className="font-display text-2xl font-bold">{t("report")}</h2>
                  <ul className="mt-3 space-y-1.5">
                    <li className="font-semibold">
                      {snap.soldOutAt !== null ? t("reportSold", { sold: n(snap.sold), time: duration(snap.soldOutAt) }) : t("reportNotSold", { sold: n(snap.sold) })}
                    </li>
                    <li className="font-display text-xl font-bold text-accent">{t("reportDouble", { n: snap.doubleSales })}</li>
                    <li>{t("reportBots", { blocked: n(snap.botsBlocked), passed: n(snap.botsPassed), tickets: n(snap.ticketsToBots) })}</li>
                    <li>{t("reportPay", { recovered: n(snap.paymentsRecovered) })}</li>
                    <li>{t("reportPeak", { peak: snap.peakLoadPct })}</li>
                    <li>{t("reportDown", { n: snap.downSeconds })}</li>
                    <li>{t("reportWaitlist", { n: n(snap.waitlisted) })}</li>
                  </ul>
                </motion.section>
              )}

              {/* C3 — event log */}
              <section className="rounded-card border border-line bg-surface p-5">
                <h2 className="mb-3 font-display text-lg font-bold">{t("log")}</h2>
                <ol className="scroll-fade max-h-72 space-y-1 overflow-y-auto font-mono text-sm" aria-live="polite">
                  {logs.map((l, i) => (
                    <li key={`${l.t}-${l.key}-${i}`} className={cn(l.key === "siteDown" && "text-danger", l.key === "soldOut" && "font-bold text-accent")}>
                      <span className="text-muted">{clock(l.t)}</span> – {t(`logs.${l.key}`, l.values ?? {})}
                    </li>
                  ))}
                </ol>
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange, fmt, disabled }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt: (v: number) => string; disabled?: boolean }) {
  return (
    <label className="block">
      <span className="flex justify-between text-sm">
        <span className="text-muted">{label}</span>
        <span className="font-semibold tabular-nums">{fmt(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="mt-1.5 w-full accent-[var(--color-accent)] disabled:opacity-50" />
    </label>
  );
}

function Toggle({ label, on, onChange, onText, offText, disabled }: { label: string; on: boolean; onChange: (v: boolean) => void; onText: string; offText: string; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm text-muted">{label}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={cn("min-h-10 min-w-20 rounded-full px-4 text-sm font-bold disabled:opacity-50", on ? "bg-accent text-accent-fg" : "bg-danger text-white")}>
        {on ? onText : offText}
      </button>
    </div>
  );
}

function Stat({ label, value, accent, danger, dim, small }: { label: string; value: string; accent?: boolean; danger?: boolean; dim?: boolean; small?: boolean }) {
  return (
    <div className={cn("rounded-card border border-line bg-surface p-4", danger && "border-danger/60 bg-danger/10", dim && "opacity-50")}>
      <p className="text-xs text-muted">{label}</p>
      <p className={cn("font-display font-bold tabular-nums", small ? "text-base" : "text-2xl", accent && "text-accent", danger && "text-danger")}>{value}</p>
    </div>
  );
}

function Chart({ title, children }: { title: string; children: React.ReactElement }) {
  return (
    <section className="rounded-card border border-line bg-surface p-4">
      <h2 className="mb-3 font-display text-base font-bold">{title}</h2>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </section>
  );
}
