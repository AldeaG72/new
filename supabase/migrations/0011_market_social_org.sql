-- Resale market, gifts, artist hub, organizer tools (venues, promo codes, staff) and the email outbox.

-- ───────── What each ticket cost its holder (basis for the resale price cap) ─────────
alter table public.tickets add column if not exists paid_cents integer;

update public.tickets t set paid_cents = x.paid
from (
  select k.id,
         round(coalesce((select avg(oi.unit_price_cents) from public.order_items oi
                         where oi.order_id = k.order_id and oi.ticket_type_id = k.ticket_type_id), 0)
               * case when s.subtotal > 0 then o.total_cents::numeric / s.subtotal else 1 end)::int as paid
  from public.tickets k
  join public.orders o on o.id = k.order_id
  join (select order_id, sum(quantity * unit_price_cents) subtotal from public.order_items group by order_id) s on s.order_id = k.order_id
) x
where x.id = t.id and t.paid_cents is null;

-- Same as 0005, plus paid_cents: the unit price minus its share of any discount.
create or replace function public.issue_order(p_order_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders;
  v_seq int := 0;
  v_issued int := 0;
  v_subtotal int;
  v_ratio numeric := 1;
  r record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'order % not found', p_order_id; end if;
  if v_order.status = 'paid' then
    return jsonb_build_object('already_paid', true,
                              'tickets', (select count(*) from public.tickets where order_id = p_order_id));
  end if;
  if v_order.status = 'refunded' then raise exception 'order % was refunded', p_order_id; end if;

  update public.orders set status = 'paid', paid_at = now(), last_error = null where id = p_order_id;
  select coalesce(sum(quantity * unit_price_cents), 0) into v_subtotal from public.order_items where order_id = p_order_id;
  if v_subtotal > 0 then v_ratio := v_order.total_cents::numeric / v_subtotal; end if;

  for r in
    select ticket_type_id, quantity, unit_price_cents from public.order_items
    where order_id = p_order_id and ticket_type_id is not null order by id
  loop
    for i in 1..r.quantity loop
      v_seq := v_seq + 1;
      insert into public.tickets (order_id, ticket_type_id, owner_id, seq, paid_cents)
      values (p_order_id, r.ticket_type_id, v_order.user_id, v_seq, round(r.unit_price_cents * v_ratio)::int)
      on conflict (order_id, seq) do nothing;
      v_issued := v_issued + 1;
    end loop;
    update public.ticket_types set quantity_sold = least(quantity_total, quantity_sold + r.quantity)
    where id = r.ticket_type_id;
  end loop;

  return jsonb_build_object('already_paid', false, 'tickets', v_issued, 'user_id', v_order.user_id, 'event_id', v_order.event_id);
end;
$$;
revoke all on function public.issue_order(uuid) from public, anon, authenticated;
grant execute on function public.issue_order(uuid) to service_role;

-- ───────── Ownership history (gifts and resales) ─────────
create table if not exists public.ticket_transfers (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  from_user uuid references public.profiles (id) on delete set null,
  to_user uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('gift', 'resale')),
  price_cents integer,
  created_at timestamptz not null default now()
);
create index if not exists ticket_transfers_ticket_idx on public.ticket_transfers (ticket_id);
alter table public.ticket_transfers enable row level security;

-- ───────── Resale market (max 90% of what the seller paid; the platform keeps 20%) ─────────
create table if not exists public.resale_listings (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  price_cents integer not null check (price_cents > 0),
  currency char(3) not null,
  paid_cents integer not null,
  status text not null default 'active' check (status in ('active', 'reserved', 'sold', 'cancelled')),
  reserved_by uuid references public.profiles (id) on delete set null,
  reserved_until timestamptz,
  buyer_id uuid references public.profiles (id) on delete set null,
  fee_cents integer,
  payout_cents integer,
  stripe_payment_intent_id text unique,
  created_at timestamptz not null default now(),
  sold_at timestamptz,
  check (price_cents <= floor(paid_cents * 0.9))
);
create unique index if not exists resale_one_open_per_ticket on public.resale_listings (ticket_id) where status in ('active', 'reserved');
create index if not exists resale_event_idx on public.resale_listings (event_id, status);
alter table public.resale_listings enable row level security;
drop policy if exists "resale: seller reads own" on public.resale_listings;
create policy "resale: seller reads own" on public.resale_listings
  for select to authenticated using (seller_id = (select auth.uid()) or buyer_id = (select auth.uid()));
revoke all on public.resale_listings from anon, authenticated;
grant select on public.resale_listings to authenticated;

-- ───────── Gifts ─────────
alter table public.profiles add column if not exists phone text;
create unique index if not exists profiles_phone_key on public.profiles (phone) where phone is not null;

create table if not exists public.ticket_gifts (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_email text,
  to_phone text,
  to_user uuid references public.profiles (id) on delete set null,
  message text check (char_length(message) <= 280),
  token text not null unique,
  status text not null default 'pending' check (status in ('pending', 'claimed', 'cancelled')),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  check (to_email is not null or to_phone is not null)
);
create unique index if not exists gifts_one_pending_per_ticket on public.ticket_gifts (ticket_id) where status = 'pending';
alter table public.ticket_gifts enable row level security;
drop policy if exists "gifts: read own" on public.ticket_gifts;
create policy "gifts: read own" on public.ticket_gifts
  for select to authenticated using (from_user = (select auth.uid()) or to_user = (select auth.uid()));
revoke all on public.ticket_gifts from anon, authenticated;
grant select on public.ticket_gifts to authenticated;

-- A gift bought at checkout: delivered right after the tickets are issued.
alter table public.orders add column if not exists gift_email text;
alter table public.orders add column if not exists gift_phone text;
alter table public.orders add column if not exists gift_message text;

-- A ticket that is listed for resale or waiting for a gift's recipient can't be used at the gate.
create or replace function public.ticket_is_locked(p_ticket uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.resale_listings where ticket_id = p_ticket and status in ('active', 'reserved'))
      or exists (select 1 from public.ticket_gifts where ticket_id = p_ticket and status = 'pending');
$$;

create or replace function public.transfer_ticket(p_ticket uuid, p_to uuid, p_kind text, p_price integer default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_from uuid;
begin
  select owner_id into v_from from public.tickets where id = p_ticket for update;
  update public.tickets set owner_id = p_to, paid_cents = coalesce(p_price, paid_cents) where id = p_ticket;
  insert into public.ticket_transfers (ticket_id, from_user, to_user, kind, price_cents) values (p_ticket, v_from, p_to, p_kind, p_price);
end;
$$;

-- Checks shared by listing and gifting: own, valid, upcoming, not already locked.
create or replace function public.assert_transferable(p_user uuid, p_ticket uuid)
returns public.tickets language plpgsql security definer set search_path = '' as $$
declare
  v_ticket public.tickets;
  v_event public.events;
begin
  select * into v_ticket from public.tickets where id = p_ticket for update;
  if not found or v_ticket.owner_id <> p_user then raise exception 'not_owner'; end if;
  if v_ticket.status <> 'valid' then raise exception 'not_valid'; end if;
  select e.* into v_event from public.events e join public.ticket_types tt on tt.event_id = e.id where tt.id = v_ticket.ticket_type_id;
  if v_event.status::text in ('canceled', 'ended') or v_event.starts_at < now() then raise exception 'event_over'; end if;
  if public.ticket_is_locked(p_ticket) then raise exception 'locked'; end if;
  return v_ticket;
end;
$$;

create or replace function public.create_listing(p_user uuid, p_ticket uuid, p_price integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ticket public.tickets;
  v_event uuid;
  v_currency char(3);
  v_paid integer;
  v_id uuid;
begin
  v_ticket := public.assert_transferable(p_user, p_ticket);
  select tt.event_id, tt.currency into v_event, v_currency from public.ticket_types tt where tt.id = v_ticket.ticket_type_id;
  v_paid := coalesce(v_ticket.paid_cents, (select price_cents from public.ticket_types where id = v_ticket.ticket_type_id));
  if p_price is null or p_price < 100 then raise exception 'price_too_low'; end if;
  if p_price > floor(v_paid * 0.9) then raise exception 'price_over_cap'; end if;
  insert into public.resale_listings (ticket_id, event_id, seller_id, price_cents, currency, paid_cents)
  values (p_ticket, v_event, p_user, p_price, v_currency, v_paid) returning id into v_id;
  return jsonb_build_object('listing_id', v_id, 'max', floor(v_paid * 0.9));
end;
$$;

create or replace function public.cancel_listing(p_user uuid, p_listing uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.resale_listings set status = 'cancelled'
  where id = p_listing and seller_id = p_user and (status = 'active' or (status = 'reserved' and reserved_until < now()));
  if not found then raise exception 'not_cancellable'; end if;
end;
$$;

-- Holds a listing for one buyer for 10 minutes while they pay.
create or replace function public.reserve_listing(p_buyer uuid, p_listing uuid)
returns public.resale_listings language plpgsql security definer set search_path = '' as $$
declare v public.resale_listings;
begin
  select * into v from public.resale_listings where id = p_listing for update;
  if not found then raise exception 'not_found'; end if;
  if v.seller_id = p_buyer then raise exception 'own_listing'; end if;
  if v.status = 'reserved' and v.reserved_by = p_buyer and v.reserved_until > now() then return v; end if;
  if not (v.status = 'active' or (v.status = 'reserved' and v.reserved_until < now())) then raise exception 'unavailable'; end if;
  update public.resale_listings set status = 'reserved', reserved_by = p_buyer, reserved_until = now() + interval '10 minutes'
  where id = p_listing returning * into v;
  return v;
end;
$$;

-- Called by the payment webhook. Idempotent: a repeated event for the same sale is a no-op.
create or replace function public.complete_resale(p_listing uuid, p_buyer uuid, p_payment_intent text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.resale_listings;
  v_fee integer;
begin
  select * into v from public.resale_listings where id = p_listing for update;
  if not found then raise exception 'not_found'; end if;
  if v.status = 'sold' then return jsonb_build_object('already', true, 'buyer', v.buyer_id); end if;
  if v.status = 'cancelled' or (v.status = 'reserved' and v.reserved_by <> p_buyer) then raise exception 'unavailable'; end if;
  v_fee := round(v.price_cents * 0.20)::int;
  update public.resale_listings
     set status = 'sold', buyer_id = p_buyer, sold_at = now(), fee_cents = v_fee, payout_cents = v.price_cents - v_fee,
         stripe_payment_intent_id = p_payment_intent, reserved_until = null
   where id = p_listing;
  perform public.transfer_ticket(v.ticket_id, p_buyer, 'resale', v.price_cents);
  return jsonb_build_object('already', false, 'seller', v.seller_id, 'ticket', v.ticket_id, 'fee', v_fee, 'payout', v.price_cents - v_fee);
end;
$$;

-- Gift: straight to an existing account (email or phone), or a claim link for someone new.
create or replace function public.gift_ticket(p_from uuid, p_ticket uuid, p_email text, p_phone text, p_message text, p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_to uuid;
  v_email text := nullif(lower(trim(p_email)), '');
  v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'), '');
begin
  perform public.assert_transferable(p_from, p_ticket);
  if v_email is null and v_phone is null then raise exception 'no_recipient'; end if;
  if v_email is not null then select id into v_to from auth.users where lower(email) = v_email; end if;
  if v_to is null and v_phone is not null then select id into v_to from public.profiles where phone = v_phone; end if;
  if v_to = p_from then raise exception 'self_gift'; end if;

  if v_to is not null then
    insert into public.ticket_gifts (ticket_id, from_user, to_email, to_phone, to_user, message, token, status, claimed_at)
    values (p_ticket, p_from, v_email, v_phone, v_to, p_message, p_token, 'claimed', now());
    perform public.transfer_ticket(p_ticket, v_to, 'gift');
    return jsonb_build_object('status', 'delivered', 'to_user', v_to);
  end if;
  insert into public.ticket_gifts (ticket_id, from_user, to_email, to_phone, message, token)
  values (p_ticket, p_from, v_email, v_phone, p_message, p_token);
  return jsonb_build_object('status', 'pending', 'token', p_token);
end;
$$;

create or replace function public.claim_gift(p_user uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ticket_gifts;
begin
  select * into v from public.ticket_gifts where token = p_token for update;
  if not found then raise exception 'not_found'; end if;
  if v.status = 'claimed' then
    if v.to_user = p_user then return jsonb_build_object('already', true, 'ticket', v.ticket_id); end if;
    raise exception 'already_claimed';
  end if;
  if v.status <> 'pending' then raise exception 'cancelled'; end if;
  if v.from_user = p_user then raise exception 'self_gift'; end if;
  update public.ticket_gifts set status = 'claimed', to_user = p_user, claimed_at = now() where id = v.id;
  perform public.transfer_ticket(v.ticket_id, p_user, 'gift');
  return jsonb_build_object('already', false, 'ticket', v.ticket_id, 'from', v.from_user);
end;
$$;

create or replace function public.cancel_gift(p_user uuid, p_gift uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.ticket_gifts set status = 'cancelled' where id = p_gift and from_user = p_user and status = 'pending';
  if not found then raise exception 'not_cancellable'; end if;
end;
$$;

-- ───────── Artist hub ─────────
alter table public.artists add column if not exists slug text;
alter table public.artists add column if not exists bio text;
alter table public.artists add column if not exists bio_ro text;
-- Real people may appear only with a visible "fictional event" notice and no photos.
alter table public.artists add column if not exists real_person boolean not null default false;
update public.artists
   set slug = trim(both '-' from regexp_replace(lower(translate(name, 'ăâîșşțţĂÂÎȘŞȚŢ', 'aaissttaaisstt')), '[^a-z0-9]+', '-', 'g'))
 where slug is null;
create unique index if not exists artists_slug_key on public.artists (slug);

create table if not exists public.artist_requests (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid references public.organizers (id) on delete cascade,
  requested_by uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(name) between 2 and 80),
  note text check (char_length(note) <= 300),
  status text not null default 'open' check (status in ('open', 'created', 'rejected')),
  artist_id uuid references public.artists (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.artist_requests enable row level security;

-- ───────── Organizer tools ─────────
alter table public.venues add column if not exists organizer_id uuid references public.organizers (id) on delete set null;
alter table public.promo_codes add column if not exists organizer_id uuid references public.organizers (id) on delete cascade;

create table if not exists public.organizer_staff (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.organizers (id) on delete cascade,
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.organizer_staff enable row level security;

-- Same as 0007, plus: an organizer's own promo code only works on that organizer's events.
create or replace function public.create_pending_order(
  p_user uuid, p_event uuid, p_reservation text, p_idempotency_key text, p_items jsonb, p_promo text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_order uuid;
  v_currency char(3);
  v_subtotal int := 0;
  v_discount int := 0;
  v_promo public.promo_codes;
  r record;
begin
  select id into v_order from public.orders where idempotency_key = p_idempotency_key;
  if found then
    return (select jsonb_build_object('order_id', id, 'total_cents', total_cents, 'discount_cents', discount_cents,
                                      'currency', currency, 'payment_intent', stripe_payment_intent_id, 'existing', true)
            from public.orders where id = v_order);
  end if;

  select currency into v_currency from public.events where id = p_event;
  if v_currency is null then raise exception 'event not found'; end if;

  if p_promo is not null and length(trim(p_promo)) > 0 then
    select p.* into v_promo from public.promo_codes p
    where upper(p.code) = upper(trim(p_promo)) and p.active
      and (p.event_id is null or p.event_id = p_event)
      and (p.organizer_id is null or exists (select 1 from public.events e where e.id = p_event and e.organizer_id = p.organizer_id))
      and (p.starts_at is null or p.starts_at <= now()) and (p.ends_at is null or p.ends_at > now())
      and (p.max_uses is null or p.uses < p.max_uses);
    if not found then raise exception 'promo_invalid'; end if;
  end if;

  insert into public.orders (user_id, event_id, status, total_cents, currency, idempotency_key, reservation_id, promo_code_id)
  values (p_user, p_event, 'pending', 0, v_currency, p_idempotency_key, p_reservation, v_promo.id)
  returning id into v_order;

  for r in
    select (i->>'ticket_type_id')::uuid tt, (i->>'upsell_id')::uuid up, (i->>'qty')::int qty
    from jsonb_array_elements(p_items) i
  loop
    if r.qty is null or r.qty < 1 then raise exception 'invalid quantity'; end if;
    if r.tt is not null then
      insert into public.order_items (order_id, ticket_type_id, quantity, unit_price_cents)
      select v_order, t.id, r.qty, t.price_cents from public.ticket_types t where t.id = r.tt and t.event_id = p_event;
      if not found then raise exception 'ticket type % not in event', r.tt; end if;
    else
      insert into public.order_items (order_id, upsell_id, quantity, unit_price_cents)
      select v_order, u.id, r.qty, u.price_cents from public.upsells u where u.id = r.up and u.event_id = p_event;
      if not found then raise exception 'upsell % not in event', r.up; end if;
    end if;
  end loop;

  select coalesce(sum(quantity * unit_price_cents), 0) into v_subtotal from public.order_items where order_id = v_order;
  if v_promo.id is not null then
    v_discount := greatest(0, least(v_subtotal - 100, case when v_promo.kind = 'percent' then (v_subtotal * v_promo.value) / 100 else v_promo.value end));
  end if;
  update public.orders set total_cents = v_subtotal - v_discount, discount_cents = v_discount where id = v_order;
  return jsonb_build_object('order_id', v_order, 'total_cents', v_subtotal - v_discount, 'discount_cents', v_discount,
                            'currency', v_currency, 'payment_intent', null, 'existing', false);
end;
$$;

-- Staff accounts come from the server only (app metadata), like every other role.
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
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(new.email, ''), '@', 1)), 60),
    case new.raw_app_meta_data ->> 'role'
      when 'organizer' then 'organizer'::public.user_role
      when 'admin' then 'admin'::public.user_role
      when 'staff' then 'staff'::public.user_role
      else 'fan'::public.user_role end,
    new.raw_user_meta_data ->> 'avatar_url',
    coalesce((new.raw_app_meta_data ->> 'is_demo')::boolean, (new.raw_user_meta_data ->> 'is_demo')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ───────── Email outbox (every notification is recorded; sent when an email key is set) ─────────
create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  subject text not null,
  html text not null,
  kind text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  provider_id text,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists email_outbox_created_idx on public.email_outbox (created_at desc);
alter table public.email_outbox enable row level security;

-- All new tables are server-only (service role); no client privileges beyond the policies above.
revoke all on public.ticket_transfers, public.artist_requests, public.organizer_staff, public.email_outbox from anon, authenticated;

revoke all on function public.ticket_is_locked(uuid), public.transfer_ticket(uuid, uuid, text, integer),
  public.assert_transferable(uuid, uuid), public.create_listing(uuid, uuid, integer), public.cancel_listing(uuid, uuid),
  public.reserve_listing(uuid, uuid), public.complete_resale(uuid, uuid, text),
  public.gift_ticket(uuid, uuid, text, text, text, text), public.claim_gift(uuid, text), public.cancel_gift(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.ticket_is_locked(uuid), public.transfer_ticket(uuid, uuid, text, integer),
  public.assert_transferable(uuid, uuid), public.create_listing(uuid, uuid, integer), public.cancel_listing(uuid, uuid),
  public.reserve_listing(uuid, uuid), public.complete_resale(uuid, uuid, text),
  public.gift_ticket(uuid, uuid, text, text, text, text), public.claim_gift(uuid, text), public.cancel_gift(uuid, uuid)
  to service_role;
