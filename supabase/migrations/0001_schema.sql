-- Pulse — core schema (spec section 3).
-- Money is stored as integer minor units (bani/cents). Default currency RON.

-- ───────────────────────── Enums ─────────────────────────
create type public.user_role as enum ('fan', 'organizer');
create type public.event_status as enum ('draft', 'published', 'on_sale', 'sold_out', 'ended');
create type public.order_status as enum ('pending', 'paid', 'failed', 'expired', 'refunded');
create type public.ticket_status as enum ('valid', 'used', 'transferred', 'resold');
create type public.waitlist_status as enum ('waiting', 'offered', 'converted', 'expired');
create type public.follow_target as enum ('organizer', 'artist');

-- ───────────────────────── Tables ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  role public.user_role not null default 'fan',
  avatar_url text,
  city text,
  favorite_genres text[] not null default '{}',
  share_attendance boolean not null default true,   -- module E privacy toggle
  onboarded boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.organizers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid unique references public.profiles (id) on delete set null,
  name text not null,
  slug text not null unique,
  logo_url text,
  bio text,
  bio_ro text,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.artists (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  genres text[] not null default '{}',
  image_url text,
  created_at timestamptz not null default now()
);

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null,
  country text not null,          -- ISO 3166-1 alpha-2
  capacity integer not null check (capacity > 0),
  lat double precision not null,
  lng double precision not null,
  address text
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.organizers (id) on delete cascade,
  venue_id uuid references public.venues (id) on delete set null,
  title text not null,
  slug text not null unique,
  description text not null default '',
  description_ro text,
  genres text[] not null default '{}',
  starts_at timestamptz not null,
  ends_at timestamptz,
  cover_image_url text,
  status public.event_status not null default 'draft',
  onsale_at timestamptz,
  max_per_order integer not null default 4 check (max_per_order between 1 and 10),
  currency char(3) not null default 'RON',
  queue_rate_per_min integer not null default 600 check (queue_rate_per_min > 0),
  presale_followers boolean not null default false,
  is_demo_launch boolean not null default false,    -- onsale_at follows the next full hour
  is_sandbox boolean not null default false,        -- mini real test (C4), hidden from feed
  social_text text,
  page_views integer not null default 0,
  created_by_ai boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

create table public.event_artists (
  event_id uuid not null references public.events (id) on delete cascade,
  artist_id uuid not null references public.artists (id) on delete cascade,
  billing_order integer not null default 0,
  primary key (event_id, artist_id)
);

-- One price wave = one row. Rows with the same event and a non-null `wave` open in order
-- (wave 0 = Early Bird, 1, 2 …). `wave is null` = independent type (e.g. VIP).
create table public.ticket_types (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  name text not null,
  description text,
  price_cents integer not null check (price_cents >= 0),
  currency char(3) not null default 'RON',
  quantity_total integer not null check (quantity_total > 0),
  quantity_sold integer not null default 0 check (quantity_sold >= 0),  -- durable mirror of confirmed sales
  wave integer,
  sales_start timestamptz,
  sales_end timestamptz,
  sort_order integer not null default 0,
  check (quantity_sold <= quantity_total)
);

create table public.upsells (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  kind text not null check (kind in ('parking', 'merch', 'vip_upgrade', 'other')),
  name text not null,
  name_ro text,
  price_cents integer not null check (price_cents >= 0),
  quantity_total integer not null check (quantity_total > 0)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  status public.order_status not null default 'pending',
  total_cents integer not null check (total_cents >= 0),
  currency char(3) not null default 'RON',
  stripe_payment_intent_id text unique,
  idempotency_key text unique,
  reservation_id text,
  last_error text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  -- "no action" (checked at end of statement) lets the daily demo reset cascade-delete events.
  ticket_type_id uuid references public.ticket_types (id),
  upsell_id uuid references public.upsells (id),
  quantity integer not null check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0),   -- copied at order time
  check ((ticket_type_id is null) <> (upsell_id is null))
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  ticket_type_id uuid not null references public.ticket_types (id),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  seq integer not null,                              -- ticket number within the order
  status public.ticket_status not null default 'valid',
  qr_token text,
  issued_at timestamptz not null default now(),
  used_at timestamptz,
  unique (order_id, seq)                             -- makes double issuing impossible
);

create table public.waitlist_entries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  ticket_type_id uuid not null references public.ticket_types (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  quantity integer not null default 1 check (quantity between 1 and 2),
  status public.waitlist_status not null default 'waiting',
  reservation_id text,
  offered_until timestamptz,
  created_at timestamptz not null default now()
);
-- One active entry per person and ticket type.
create unique index waitlist_one_active
  on public.waitlist_entries (ticket_type_id, user_id)
  where status in ('waiting', 'offered');

create table public.follows (
  user_id uuid not null references public.profiles (id) on delete cascade,
  target_type public.follow_target not null,
  target_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, target_type, target_id)
);

create table public.friendships (
  user_id uuid not null references public.profiles (id) on delete cascade,
  friend_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

create table public.ai_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  prompt text not null,
  output jsonb,
  cached boolean not null default false,
  created_at timestamptz not null default now()
);

-- ───────────────────────── Indexes ─────────────────────────
create index events_status_starts_idx on public.events (status, starts_at);
create index events_organizer_idx on public.events (organizer_id);
create index event_artists_artist_idx on public.event_artists (artist_id);
create index ticket_types_event_idx on public.ticket_types (event_id, sort_order);
create index upsells_event_idx on public.upsells (event_id);
create index orders_user_idx on public.orders (user_id, created_at desc);
create index orders_event_paid_idx on public.orders (event_id, paid_at);
create index order_items_order_idx on public.order_items (order_id);
create index tickets_owner_idx on public.tickets (owner_id);
create index tickets_type_idx on public.tickets (ticket_type_id);
create index waitlist_event_idx on public.waitlist_entries (event_id, created_at);
create index follows_target_idx on public.follows (target_type, target_id);
create index friendships_friend_idx on public.friendships (friend_id);
create index ai_generations_user_idx on public.ai_generations (user_id, created_at desc);

-- ───────────────────────── New-user trigger ─────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, role, avatar_url, is_demo)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, ''), '@', 1)),
    case when new.raw_user_meta_data ->> 'role' = 'organizer'
         then 'organizer'::public.user_role else 'fan'::public.user_role end,
    new.raw_user_meta_data ->> 'avatar_url',
    coalesce((new.raw_user_meta_data ->> 'is_demo')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
