import "server-only";
import { redirect } from "next/navigation";
import { createServiceClient, getViewer } from "@/lib/supabase/server";

/** Map pins for the cities biletzel covers: a new venue is placed at its city's centre. */
export const CITY_COORDS: Record<string, { country: string; lat: number; lng: number }> = {
  "Cluj-Napoca": { country: "RO", lat: 46.7712, lng: 23.6236 },
  "București": { country: "RO", lat: 44.4268, lng: 26.1025 },
  Timișoara: { country: "RO", lat: 45.7489, lng: 21.2087 },
  Iași: { country: "RO", lat: 47.1585, lng: 27.6014 },
  Brașov: { country: "RO", lat: 45.6427, lng: 25.5887 },
  Constanța: { country: "RO", lat: 44.1598, lng: 28.6348 },
  Berlin: { country: "DE", lat: 52.52, lng: 13.405 },
  Amsterdam: { country: "NL", lat: 52.3676, lng: 4.9041 },
  Barcelona: { country: "ES", lat: 41.3874, lng: 2.1686 },
  Lisboa: { country: "PT", lat: 38.7223, lng: -9.1393 },
  Budapest: { country: "HU", lat: 47.4979, lng: 19.0402 },
  Praha: { country: "CZ", lat: 50.0755, lng: 14.4378 },
  Wien: { country: "AT", lat: 48.2082, lng: 16.3738 },
  Warszawa: { country: "PL", lat: 52.2297, lng: 21.0122 },
};

/** The signed-in organizer and their organizer profile; anyone else is sent to sign in. */
export async function requireOrganizer(next = "/organizer") {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "organizer") redirect(`/login?next=${encodeURIComponent(next)}`);
  const db = createServiceClient();
  const { data: org } = await db.from("organizers").select("id, name, slug").eq("owner_id", viewer.id).single();
  if (!org) redirect("/organizer");
  return { viewer, org, db };
}

/** An event, only if it belongs to this organizer. */
export async function ownEventFor(orgId: string, eventId: string) {
  const { data } = await createServiceClient()
    .from("events")
    .select("id, slug, title, description, description_ro, starts_at, venue_id, status, currency, organizer_id")
    .eq("id", eventId)
    .eq("organizer_id", orgId)
    .maybeSingle();
  return data;
}
