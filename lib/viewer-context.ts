import "server-only";
import { createClient, type Viewer } from "@/lib/supabase/server";

export type FriendGoing = { friend_id: string; display_name: string; avatar_url: string | null };

export type ViewerContext = {
  city: string | null;
  genres: string[];
  followedOrganizers: Set<string>;
  friendsGoing: Map<string, FriendGoing[]>; // event id → friends with a valid ticket
};

/** Personal signals for the feed, read through RLS as the signed-in user. */
export async function getViewerContext(viewer: Viewer | null, eventIds: string[]): Promise<ViewerContext | null> {
  if (!viewer) return null;
  const supabase = await createClient();
  const [profile, follows, friends] = await Promise.all([
    supabase.from("profiles").select("city, favorite_genres").eq("id", viewer.id).single(),
    supabase.from("follows").select("target_id").eq("user_id", viewer.id).eq("target_type", "organizer"),
    supabase.rpc("friends_going", { p_event_ids: eventIds }),
  ]);
  const friendsGoing = new Map<string, FriendGoing[]>();
  for (const row of (friends.data ?? []) as (FriendGoing & { event_id: string })[]) {
    const list = friendsGoing.get(row.event_id) ?? [];
    list.push({ friend_id: row.friend_id, display_name: row.display_name, avatar_url: row.avatar_url });
    friendsGoing.set(row.event_id, list);
  }
  return {
    city: profile.data?.city ?? null,
    genres: profile.data?.favorite_genres ?? [],
    followedOrganizers: new Set((follows.data ?? []).map((f) => f.target_id as string)),
    friendsGoing,
  };
}

/** Spec A1: score = shared genres × 3 + same city × 2 + friends going × 2 + follows organizer × 1. */
export function recommendationScore(
  e: { id: string; genres: string[]; organizer_id: string; venues: { city: string } | null },
  ctx: ViewerContext,
) {
  const shared = e.genres.filter((g) => ctx.genres.includes(g)).length;
  const sameCity = e.venues?.city && e.venues.city === ctx.city ? 1 : 0;
  const friends = ctx.friendsGoing.get(e.id)?.length ?? 0;
  const follows = ctx.followedOrganizers.has(e.organizer_id) ? 1 : 0;
  return shared * 3 + sameCity * 2 + friends * 2 + follows;
}
