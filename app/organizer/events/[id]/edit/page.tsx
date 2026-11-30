import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { ArtistChecklist } from "@/components/artist-checklist";
import { SiteHeader } from "@/components/site-header";
import { cancelEvent, updateEvent } from "@/app/organizer/tools-actions";
import { ownEventFor, requireOrganizer } from "@/lib/organizer-tools";

const field = "min-h-12 w-full rounded-xl border border-line bg-bg px-4 text-fg focus:border-accent focus:outline-none";

/** "2026-02-04T18:00:00Z" → "2026-02-04T20:00" in Romania's time, for a datetime-local input. */
function toLocalInput(iso: string) {
  const parts = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  return parts.replace(" ", "T");
}

export default async function EditEventPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const { viewer, org, db } = await requireOrganizer(`/organizer/events/${id}/edit`);
  const t = await getTranslations("orgTools");
  const ev = await ownEventFor(org.id, id);
  if (!ev) notFound();
  const [{ data: venues }, { data: artists }, { data: lineup }] = await Promise.all([
    db.from("venues").select("id, name, city, organizer_id").or(`organizer_id.is.null,organizer_id.eq.${org.id}`).order("city").order("name"),
    db.from("artists").select("id, name, image_url, genres").not("slug", "is", null).order("name"),
    db.from("event_artists").select("artist_id").eq("event_id", id).order("billing_order"),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl px-5 pb-16 pt-5 sm:px-8">
      <SiteHeader viewer={viewer} />
      <Link href={`/organizer/events/${id}`} className="mt-8 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden /> {t("backToDashboard")}
      </Link>
      <h1 className="mt-3 font-poster text-5xl font-black leading-none">{t("editTitle")}</h1>

      {ev.status === "canceled" ? (
        <p className="mt-6 rounded-card border border-danger/40 bg-danger/10 p-4">{t("isCanceled")}</p>
      ) : (
        <>
          <form action={updateEvent} className="mt-8 space-y-5">
            <input type="hidden" name="eventId" value={ev.id} />
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">{t("fTitle")}</span>
              <input name="title" required maxLength={120} defaultValue={ev.title} className={field} />
            </label>
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">{t("fStarts")}</span>
                <input name="startsAt" type="datetime-local" required defaultValue={toLocalInput(ev.starts_at)} className={field} />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">{t("fVenue")}</span>
                <select name="venueId" defaultValue={ev.venue_id ?? ""} className={field}>
                  {(venues ?? []).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.city} · {v.name}
                      {v.organizer_id ? ` (${t("ownVenue")})` : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {/* The line-up: artists added here appear on the event and their followers are told */}
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">{t("fArtists")}</legend>
              <p className="text-xs text-muted">{t("fArtistsHint")}</p>
              <ArtistChecklist
                artists={(artists ?? []).map((a) => ({ id: a.id, name: a.name, image: a.image_url, genres: a.genres ?? [] }))}
                selected={(lineup ?? []).map((l) => l.artist_id)}
                labels={{ search: t("fArtistsSearch"), chosen: t("fArtistsChosen"), none: t("fArtistsNone") }}
              />
            </fieldset>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">{t("fDescription")}</span>
              <textarea name="description" rows={5} maxLength={2000} defaultValue={ev.description ?? ""} className={`${field} py-3`} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">{t("fDescriptionRo")}</span>
              <textarea name="descriptionRo" rows={5} maxLength={2000} defaultValue={ev.description_ro ?? ""} className={`${field} py-3`} />
            </label>
            <button type="submit" className="inline-flex min-h-12 items-center rounded-full bg-accent px-6 font-semibold text-accent-fg">{t("save")}</button>
          </form>

          {/* Cancelling is separate and asks for an explicit confirmation: it refunds everyone. */}
          <section className="mt-14 rounded-card border border-danger/40 p-5">
            <h2 className="flex items-center gap-2 font-display text-xl font-bold text-danger">
              <TriangleAlert className="size-5" aria-hidden /> {t("cancelTitle")}
            </h2>
            <p className="mt-2 text-sm text-muted">{t("cancelText")}</p>
            <form action={cancelEvent} className="mt-4 space-y-3">
              <input type="hidden" name="eventId" value={ev.id} />
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" name="confirm" required className="mt-0.5 size-5 accent-[var(--color-danger)]" />
                {t("cancelConfirm", { title: ev.title })}
              </label>
              {error === "confirm" && <p role="alert" className="text-sm text-danger">{t("cancelNeedsConfirm")}</p>}
              <button type="submit" className="inline-flex min-h-11 items-center rounded-full border border-danger px-5 text-sm font-semibold text-danger hover:bg-danger/10">
                {t("cancelButton")}
              </button>
            </form>
          </section>
        </>
      )}
    </div>
  );
}
