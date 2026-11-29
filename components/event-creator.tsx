"use client";

import { useActionState, useState } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { motion } from "framer-motion";
import { CircleAlert, Loader2, Plus, RefreshCw, Sparkles, Trash2, Wand2 } from "lucide-react";
import { publishEvent, type PublishState } from "@/app/organizer/new/actions";
import { GENRES, type GeneratedEvent, type Venue } from "@/lib/ai/schema";
import { cn } from "@/lib/utils";

type Source = "example" | "ai" | "template";
const money = (v: number, cur: string, locale: string) =>
  new Intl.NumberFormat(locale === "ro" ? "ro-RO" : "en-GB", { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(v);

export function EventCreator({ examples, venues, aiLive }: { examples: { prompt: string; draft: GeneratedEvent }[]; venues: Venue[]; aiLive: boolean }) {
  const t = useTranslations("creator");
  const locale = useLocale();
  const [prompt, setPrompt] = useState("");
  const [draft, setDraft] = useState<GeneratedEvent | null>(null);
  const [source, setSource] = useState<{ kind: Source; attempts?: number } | null>(null);
  const [busy, setBusy] = useState<false | "all" | "prices" | "description">(false);
  const [error, setError] = useState<string | null>(null);
  const [state, publish, publishing] = useActionState<PublishState, FormData>(publishEvent, {});

  async function generate(focus?: "prices" | "description") {
    setBusy(focus ?? "all");
    setError(null);
    try {
      const res = await fetch("/api/ai/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt, focus, website: "" }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "generic");
      const next = data.draft as GeneratedEvent;
      setDraft((cur) =>
        focus === "prices" && cur ? { ...cur, ticket_types: next.ticket_types, why: { ...cur.why, prices: next.why.prices, quantities: next.why.quantities } }
        : focus === "description" && cur ? { ...cur, description_en: next.description_en, description_ro: next.description_ro, social_post: next.social_post }
        : next,
      );
      setSource({ kind: data.source, attempts: data.attempts });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const venue = draft ? venues.find((v) => v.id === draft.venue_id) : undefined;
  const total = draft?.ticket_types.reduce((s, x) => s + x.quantity, 0) ?? 0;
  const update = (patch: Partial<GeneratedEvent>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const updateType = (i: number, patch: Partial<GeneratedEvent["ticket_types"][number]>) =>
    setDraft((d) => (d ? { ...d, ticket_types: d.ticket_types.map((x, j) => (j === i ? { ...x, ...patch } : x)) } : d));
  const descKey = locale === "ro" ? "description_ro" : "description_en";

  return (
    <div className="space-y-8">
      {/* 1) Input */}
      <section className="rounded-card border border-line bg-surface p-5">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          maxLength={600}
          placeholder={t("placeholder")}
          className="w-full resize-y rounded-xl border border-line bg-bg p-4 text-base outline-none focus:border-accent"
          aria-label={t("title")}
        />
        <p className="mt-3 text-sm text-muted">{t("examples")}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {examples.map((ex) => (
            <button
              key={ex.prompt}
              type="button"
              onClick={() => {
                setPrompt(ex.prompt);
                setDraft(ex.draft);
                setSource({ kind: "example" });
                setError(null);
              }}
              className="min-h-11 rounded-full border border-line px-4 py-2 text-left text-sm hover:border-accent hover:text-fg"
            >
              {ex.prompt}
            </button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void generate()} disabled={!!busy || prompt.trim().length < 10} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-6 font-semibold text-accent-fg disabled:opacity-50">
            {busy === "all" ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Sparkles className="size-5" aria-hidden />}
            {busy === "all" ? t("generating") : t("generate")}
          </button>
          {!aiLive && <p className="text-xs text-muted">{t("noKey")}</p>}
        </div>
        {error && <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-danger"><CircleAlert className="size-4" aria-hidden />{t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.generic")}</p>}
      </section>

      {/* 2) Review: editable form (left) + live fan preview (right) */}
      {draft && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="grid gap-8 lg:grid-cols-[1fr_380px]">
          <form action={publish} className="space-y-5">
            <input type="hidden" name="draft" value={JSON.stringify(draft)} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-bold">{t("review")}</h2>
              <p className="flex items-center gap-1.5 rounded-full bg-accent/10 px-3 py-1 text-xs font-medium text-accent">
                <Wand2 className="size-3.5" aria-hidden />
                {source?.kind === "example" ? t("fromExample") : source?.kind === "ai" ? t("fromAi", { attempts: source.attempts ?? 1 }) : t("fromTemplate")}
              </p>
            </div>

            <Field label={t("fTitle")}>
              <input value={draft.title} onChange={(e) => update({ title: e.target.value })} className={inputCls} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("fDate")} why={draft.why.date} whyLabel={t("why")}>
                <input type="datetime-local" value={draft.starts_at_local} onChange={(e) => update({ starts_at_local: e.target.value })} className={inputCls} />
              </Field>
              <Field label={t("fVenue")} why={draft.why.venue} whyLabel={t("why")}>
                <select value={draft.venue_id} onChange={(e) => update({ venue_id: e.target.value, currency: venues.find((v) => v.id === e.target.value)?.country === "RO" ? "RON" : "EUR" })} className={inputCls}>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.city} · {v.name} ({v.capacity})
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label={t("fGenres")}>
              <div className="flex flex-wrap gap-2">
                {GENRES.map((g) => (
                  <button key={g} type="button" aria-pressed={draft.genres.includes(g)} onClick={() => update({ genres: draft.genres.includes(g) ? draft.genres.filter((x) => x !== g) : [...draft.genres, g] })} className={cn("min-h-10 rounded-full border px-3 text-sm", draft.genres.includes(g) ? "border-accent bg-accent/15 text-accent" : "border-line text-muted")}>
                    {g}
                  </button>
                ))}
              </div>
            </Field>
            <Field label={t("fDescription")} action={<Regen onClick={() => void generate("description")} busy={busy === "description"} disabled={!!busy || prompt.trim().length < 10} label={t("regenDescription")} />}>
              <textarea value={draft[descKey]} onChange={(e) => update({ [descKey]: e.target.value } as Partial<GeneratedEvent>)} rows={4} className={inputCls} />
            </Field>

            <Field label={t("fTickets")} why={`${draft.why.prices} ${draft.why.quantities}`} whyLabel={t("why")} action={<Regen onClick={() => void generate("prices")} busy={busy === "prices"} disabled={!!busy || prompt.trim().length < 10} label={t("regenPrices")} />}>
              <div className="space-y-2">
                {draft.ticket_types.map((tt, i) => (
                  <div key={i} className="grid grid-cols-[1fr_84px_92px_70px_40px] items-center gap-2">
                    <input aria-label={t("fName")} value={tt.name} onChange={(e) => updateType(i, { name: e.target.value })} className={inputCls} />
                    <input aria-label={t("fPrice")} type="number" min={1} value={tt.price} onChange={(e) => updateType(i, { price: Number(e.target.value) })} className={inputCls} />
                    <input aria-label={t("fQty")} type="number" min={1} value={tt.quantity} onChange={(e) => updateType(i, { quantity: Number(e.target.value) })} className={inputCls} />
                    <span className="text-center text-xs text-muted">{tt.wave === null ? t("vip") : `${t("fWave")} ${tt.wave}`}</span>
                    <button type="button" aria-label="−" onClick={() => update({ ticket_types: draft.ticket_types.filter((_, j) => j !== i) })} className="grid size-10 place-items-center rounded-full text-muted hover:text-danger">
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => update({ ticket_types: [...draft.ticket_types, { name: `Wave ${draft.ticket_types.length}`, wave: draft.ticket_types.filter((x) => x.wave !== null).length, price: draft.ticket_types.at(-1)?.price ?? 100, quantity: 100 }] })} className="inline-flex min-h-10 items-center gap-1 text-sm text-accent">
                  <Plus className="size-4" aria-hidden /> {t("fTickets")}
                </button>
                <p className={cn("text-xs", venue && total > venue.capacity ? "text-danger" : "text-muted")}>{t("total", { total, capacity: venue?.capacity ?? 0 })}</p>
              </div>
            </Field>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t("fMax")}>
                <input type="number" min={1} max={10} value={draft.max_per_order} onChange={(e) => update({ max_per_order: Number(e.target.value) })} className={inputCls} />
              </Field>
              <Field label={t("fQueue")}>
                <input type="number" min={50} value={draft.launch.queue_rate_per_min} onChange={(e) => update({ launch: { ...draft.launch, queue_rate_per_min: Number(e.target.value) } })} className={inputCls} />
              </Field>
              <Field label={t("fOnsale")}>
                <input type="number" min={0} max={60} value={draft.launch.onsale_days_from_now} onChange={(e) => update({ launch: { ...draft.launch, onsale_days_from_now: Number(e.target.value) } })} className={inputCls} />
              </Field>
            </div>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" checked={draft.launch.presale_followers} onChange={(e) => update({ launch: { ...draft.launch, presale_followers: e.target.checked } })} className="size-5 accent-[var(--color-accent)]" />
              {t("fPresale")}
            </label>
            <Why label={t("why")} text={draft.why.launch} />

            <Field label={t("fUpsells")} why={draft.why.upsells} whyLabel={t("why")}>
              <ul className="space-y-1 text-sm">
                {draft.upsells.map((u, i) => (
                  <li key={i} className="flex justify-between rounded-lg bg-bg px-3 py-2">
                    <span>{locale === "ro" ? u.name_ro : u.name_en}</span>
                    <span className="tabular-nums text-muted">+{money(u.price, draft.currency, locale)}</span>
                  </li>
                ))}
              </ul>
            </Field>
            <Field label={t("fSocial")}>
              <textarea value={draft.social_post} onChange={(e) => update({ social_post: e.target.value })} rows={2} className={inputCls} />
            </Field>

            {state.error && <p role="alert" className="flex items-center gap-2 text-sm text-danger"><CircleAlert className="size-4" aria-hidden />{state.error}</p>}
            <button type="submit" disabled={publishing} className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-accent px-6 font-semibold text-accent-fg disabled:opacity-60">
              {publishing && <Loader2 className="size-5 animate-spin" aria-hidden />}
              {publishing ? t("publishing") : t("publish")}
            </button>
          </form>

          <aside className="lg:sticky lg:top-6 lg:self-start">
            <p className="mb-2 text-sm font-medium text-muted">{t("preview")}</p>
            <div className="overflow-hidden rounded-card border border-line bg-surface">
              <div className="relative aspect-[16/10] bg-surface-2">
                <Image src={`/covers/${draft.genres[0] ?? "indie"}-${draft.genres[0] === "hip-hop" ? 2 : 1}.jpg`} alt="" fill sizes="380px" className="object-cover" />
              </div>
              <div className="space-y-1 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-accent">{draft.starts_at_local.replace("T", " · ")}</p>
                <h3 className="font-display text-xl font-bold">{draft.title || "—"}</h3>
                <p className="text-sm text-muted">{venue ? `${venue.name} · ${venue.city}` : ""}</p>
                <p className="line-clamp-4 pt-2 text-sm text-muted">{draft[descKey]}</p>
                <ul className="space-y-1 pt-3">
                  {draft.ticket_types.map((tt, i) => (
                    <li key={i} className={cn("flex justify-between rounded-lg border px-3 py-2 text-sm", i === 0 ? "border-accent" : "border-line opacity-70")}>
                      <span>{tt.name}</span>
                      <span className="font-semibold tabular-nums">{money(tt.price, draft.currency, locale)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </aside>
        </motion.div>
      )}
    </div>
  );
}

const inputCls = "w-full min-h-11 rounded-xl border border-line bg-bg px-3 py-2 outline-none focus:border-accent";

function Field({ label, children, why, whyLabel, action }: { label: string; children: React.ReactNode; why?: string; whyLabel?: string; action?: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        {action}
      </div>
      {children}
      {why && whyLabel && <Why label={whyLabel} text={why} />}
    </div>
  );
}

function Why({ label, text }: { label: string; text: string }) {
  return (
    <p className="mt-1.5 rounded-lg border-l-2 border-accent bg-accent/5 px-3 py-1.5 text-xs text-muted">
      <span className="font-semibold text-accent">{label}: </span>
      {text}
    </p>
  );
}

function Regen({ onClick, busy, disabled, label }: { onClick: () => void; busy: boolean; disabled: boolean; label: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-medium hover:border-accent disabled:opacity-40">
      <RefreshCw className={cn("size-3.5", busy && "animate-spin")} aria-hidden /> {label}
    </button>
  );
}
