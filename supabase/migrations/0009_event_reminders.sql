-- "Notify me" and the organizer's reminder: an in-app banner shown once notify_at has passed.
-- Fans create their own (notify_at = sale opening); organizers nudge their followers through
-- the server (service role), never directly.
create table if not exists public.event_reminders (
  user_id uuid not null references public.profiles (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  notify_at timestamptz not null,
  source text not null default 'fan' check (source in ('fan', 'organizer')),
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);
create index if not exists event_reminders_due_idx on public.event_reminders (user_id, notify_at) where seen_at is null;
create index if not exists event_reminders_event_idx on public.event_reminders (event_id);

alter table public.event_reminders enable row level security;

drop policy if exists "reminders: read own" on public.event_reminders;
create policy "reminders: read own" on public.event_reminders
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "reminders: insert own" on public.event_reminders;
create policy "reminders: insert own" on public.event_reminders
  for insert to authenticated with check (user_id = (select auth.uid()) and source = 'fan');
drop policy if exists "reminders: update own" on public.event_reminders;
create policy "reminders: update own" on public.event_reminders
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "reminders: delete own" on public.event_reminders;
create policy "reminders: delete own" on public.event_reminders
  for delete to authenticated using (user_id = (select auth.uid()));

-- New tables get every privilege by default; fans may only mark a reminder as seen.
revoke all on public.event_reminders from anon, authenticated;
grant select, insert, delete on public.event_reminders to authenticated;
grant update (seen_at) on public.event_reminders to authenticated;
