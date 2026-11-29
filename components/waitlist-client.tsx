"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FlaskConical, Loader2, Users } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  eventId: string;
  slug: string;
  types: { id: string; name: string }[];
  initialPosition: number | null;
  initialType: string;
  offer: { reservationId: string; until: string; ticketTypeId: string; qty: number } | null;
};

/** B3 — join the waitlist, see your place, and (demo) watch a returned ticket reach you. */
export function WaitlistClient({ eventId, slug, types, initialPosition, initialType, offer }: Props) {
  const t = useTranslations("waitlist");
  const router = useRouter();
  const [type, setType] = useState(initialType);
  const [qty, setQty] = useState(1);
  const [position, setPosition] = useState<number | null>(initialPosition);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function call(body: object) {
    setBusy(true);
    try {
      const res = await fetch("/api/waitlist/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eventId, ticketTypeId: type, qty, ...body }) });
      return await res.json();
    } finally {
      setBusy(false);
    }
  }

  if (offer) {
    return (
      <section className="mt-6 rounded-card border border-accent bg-accent/10 p-6">
        <h2 className="font-display text-2xl font-bold">{t("offerTitle")}</h2>
        <p className="mt-1">{t("offerText", { time: new Date(offer.until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })}</p>
        <Link href={`/e/${slug}/checkout?res=${offer.reservationId}`} className="mt-4 inline-flex min-h-12 items-center rounded-full bg-accent px-6 font-semibold text-accent-fg">
          {t("payNow")}
        </Link>
      </section>
    );
  }

  return (
    <div className="mt-6 space-y-5">
      <fieldset className="space-y-2" disabled={position !== null}>
        <legend className="mb-1 text-sm font-medium">{t("type")}</legend>
        {types.map((x) => (
          <label key={x.id} className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-card border px-4", type === x.id ? "border-accent bg-accent/5" : "border-line")}>
            <input type="radio" name="type" checked={type === x.id} onChange={() => setType(x.id)} className="size-4 accent-[var(--color-accent)]" />
            {x.name}
          </label>
        ))}
      </fieldset>
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium">{t("qty")}</span>
        {[1, 2].map((n) => (
          <button key={n} type="button" disabled={position !== null} aria-pressed={qty === n} onClick={() => setQty(n)} className={cn("min-h-11 min-w-11 rounded-full border font-semibold", qty === n ? "border-fg bg-fg text-bg" : "border-line")}>
            {n}
          </button>
        ))}
      </div>

      {position === null ? (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            const r = await call({});
            if (r.position) setPosition(r.position);
          }}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-fg px-6 font-semibold text-bg disabled:opacity-60"
        >
          {busy && <Loader2 className="size-5 animate-spin" aria-hidden />} {busy ? t("joining") : t("join")}
        </button>
      ) : (
        // Joining lands as a confirmation: your place appears, it isn't just swapped in.
        <motion.p
          initial={{ opacity: 0, y: 10, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 30 }}
          className="flex items-center gap-2 rounded-card border border-accent/50 bg-accent/10 p-5 font-display text-xl font-bold"
        >
          <Users className="size-6 text-accent" aria-hidden /> {t("position", { position })}
        </motion.p>
      )}

      {position !== null && (
        <div className="rounded-card border border-dashed border-line p-4">
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              const r = await call({ demoReturn: true });
              setNote(r.offered ? t("offered") : t("nobody"));
              router.refresh();
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 text-sm font-medium hover:border-accent"
          >
            <FlaskConical className="size-4 text-accent" aria-hidden /> {t("demoReturn")}
          </button>
          <p className="mt-2 text-xs text-muted">{t("demoNote")}</p>
          {note && <p className="mt-2 text-sm" role="status">{note}</p>}
        </div>
      )}
    </div>
  );
}
