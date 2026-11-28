-- Pulse — Row Level Security (spec section 3).
-- Rules:
--  * anyone reads public events (published / on_sale / sold_out / ended) + their artists, venues, ticket types
--  * a fan sees only their own orders, tickets and waitlist entries
--  * an organizer sees and edits only their own events and those events' orders
--  * orders, tickets and waitlist entries are written ONLY by the server (service role bypasses RLS)

alter table public.profiles enable row level security;
alter table public.organizers enable row level security;
alter table public.artists enable row level security;
alter table public.venues enable row level security;
alter table public.events enable row level security;
alter table public.event_artists enable row level security;
alter table public.ticket_types enable row level security;
alter table public.upsells enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.tickets enable row level security;
alter table public.waitlist_entries enable row level security;
alter table public.follows enable row level security;
alter table public.friendships enable row level security;
alter table public.ai_generations enable row level security;

-- ───────────── Helpers (security definer, so policies don't recurse) ─────────────
create or replace function public.is_public_event(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.events e
    where e.id = p_event_id
      and e.status in ('published', 'on_sale', 'sold_out', 'ended')
      and not e.is_sandbox
  );
$$;

create or replace function public.owns_event(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.events e
    join public.organizers o on o.id = e.organizer_id
    where e.id = p_event_id and o.owner_id = (select auth.uid())
  );
$$;

create or replace function public.owns_organizer(p_organizer_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.organizers o
    where o.id = p_organizer_id and o.owner_id = (select auth.uid())
  );
$$;

create or replace function public.is_friend(p_other uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where f.user_id = (select auth.uid()) and f.friend_id = p_other
  );
$$;

revoke all on function public.is_public_event(uuid), public.owns_event(uuid),
  public.owns_organizer(uuid), public.is_friend(uuid) from public;
grant execute on function public.is_public_event(uuid), public.owns_event(uuid),
  public.owns_organizer(uuid), public.is_friend(uuid) to anon, authenticated;

-- ───────────── profiles ─────────────
create policy "profiles: read self or friends" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.is_friend(id));

create policy "profiles: update self" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Users may edit their own profile fields, but never their role or demo flag.
revoke update on public.profiles from authenticated;
grant update (display_name, avatar_url, city, favorite_genres, share_attendance, onboarded)
  on public.profiles to authenticated;

-- ───────────── organizers / artists / venues (public catalog) ─────────────
create policy "organizers: public read" on public.organizers
  for select to anon, authenticated using (true);
create policy "organizers: owner update" on public.organizers
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "artists: public read" on public.artists
  for select to anon, authenticated using (true);

create policy "venues: public read" on public.venues
  for select to anon, authenticated using (true);

-- ───────────── events ─────────────
create policy "events: public read" on public.events
  for select to anon, authenticated
  using (status in ('published', 'on_sale', 'sold_out', 'ended') and not is_sandbox);

create policy "events: organizer read own" on public.events
  for select to authenticated
  using (public.owns_organizer(organizer_id));

create policy "events: organizer insert own" on public.events
  for insert to authenticated
  with check (public.owns_organizer(organizer_id));

create policy "events: organizer update own" on public.events
  for update to authenticated
  using (public.owns_organizer(organizer_id))
  with check (public.owns_organizer(organizer_id));

-- Counters and demo/sandbox flags stay server-only.
revoke update on public.events from authenticated;
grant update (venue_id, title, slug, description, description_ro, genres, starts_at, ends_at,
              cover_image_url, status, onsale_at, max_per_order, currency, queue_rate_per_min,
              presale_followers, social_text, created_by_ai)
  on public.events to authenticated;

create policy "events: organizer delete own drafts" on public.events
  for delete to authenticated
  using (public.owns_organizer(organizer_id) and status = 'draft');

-- ───────────── event_artists / ticket_types / upsells ─────────────
create policy "event_artists: read" on public.event_artists
  for select to anon, authenticated
  using (public.is_public_event(event_id) or public.owns_event(event_id));
create policy "event_artists: organizer write" on public.event_artists
  for all to authenticated
  using (public.owns_event(event_id))
  with check (public.owns_event(event_id));

create policy "ticket_types: read" on public.ticket_types
  for select to anon, authenticated
  using (public.is_public_event(event_id) or public.owns_event(event_id));
create policy "ticket_types: organizer write" on public.ticket_types
  for all to authenticated
  using (public.owns_event(event_id))
  with check (public.owns_event(event_id));
-- quantity_sold is maintained by the server only (a column-level revoke would not override
-- the table-level grant, so grant the editable columns explicitly).
revoke update on public.ticket_types from authenticated;
grant update (name, description, price_cents, currency, quantity_total, wave,
              sales_start, sales_end, sort_order)
  on public.ticket_types to authenticated;

create policy "upsells: read" on public.upsells
  for select to anon, authenticated
  using (public.is_public_event(event_id) or public.owns_event(event_id));
create policy "upsells: organizer write" on public.upsells
  for all to authenticated
  using (public.owns_event(event_id))
  with check (public.owns_event(event_id));

-- ───────────── orders / order_items / tickets (read-only from the browser) ─────────────
create policy "orders: read own or organizer" on public.orders
  for select to authenticated
  using (user_id = (select auth.uid()) or public.owns_event(event_id));

create policy "order_items: read via order" on public.order_items
  for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id
      and (o.user_id = (select auth.uid()) or public.owns_event(o.event_id))
  ));

create policy "tickets: read own or organizer" on public.tickets
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or exists (
      select 1 from public.ticket_types tt
      where tt.id = ticket_type_id and public.owns_event(tt.event_id)
    )
  );

-- ───────────── waitlist ─────────────
create policy "waitlist: read own or organizer" on public.waitlist_entries
  for select to authenticated
  using (user_id = (select auth.uid()) or public.owns_event(event_id));

-- ───────────── social ─────────────
create policy "follows: read own" on public.follows
  for select to authenticated using (user_id = (select auth.uid()));
create policy "follows: insert own" on public.follows
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "follows: delete own" on public.follows
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "friendships: read own" on public.friendships
  for select to authenticated using (user_id = (select auth.uid()));

create policy "ai_generations: read own" on public.ai_generations
  for select to authenticated using (user_id = (select auth.uid()));

-- ───────────── "Friends going" without exposing friends' tickets ─────────────
-- Returns, for the signed-in user, which friends hold valid tickets to the given events.
-- Respects each friend's share_attendance toggle.
create or replace function public.friends_going(p_event_ids uuid[])
returns table (event_id uuid, friend_id uuid, display_name text, avatar_url text)
language sql stable security definer set search_path = ''
as $$
  select distinct tt.event_id, p.id, p.display_name, p.avatar_url
  from public.friendships f
  join public.profiles p on p.id = f.friend_id and p.share_attendance
  join public.tickets t on t.owner_id = p.id and t.status = 'valid'
  join public.ticket_types tt on tt.id = t.ticket_type_id
  where f.user_id = (select auth.uid())
    and tt.event_id = any (p_event_ids);
$$;
revoke all on function public.friends_going(uuid[]) from public;
grant execute on function public.friends_going(uuid[]) to authenticated;

-- Live organizer dashboard (D2): new orders stream through Realtime, filtered by RLS.
alter publication supabase_realtime add table public.orders;
