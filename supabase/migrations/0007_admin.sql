-- Platform administration (biletzel admin panel). These tables are read and written only by
-- the server with the service role, after checking the caller's role is 'admin':
-- RLS is enabled with no policies, so anon/authenticated clients can't touch them.

-- New users: map role 'admin' from metadata too.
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
    case new.raw_user_meta_data ->> 'role'
      when 'organizer' then 'organizer'::public.user_role
      when 'admin' then 'admin'::public.user_role
      else 'fan'::public.user_role end,
    new.raw_user_meta_data ->> 'avatar_url',
    coalesce((new.raw_user_meta_data ->> 'is_demo')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ───────── Tickets: print templates ─────────
create table public.ticket_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  layout text not null default 'classic' check (layout in ('classic', 'festival', 'minimal')),
  accent text not null default '#a6e51f',
  show_venue_map boolean not null default true,
  footer_text text,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

-- ───────── Accreditations (press, artists, staff, sponsors) ─────────
create table public.accreditation_groups (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  name text not null,
  color text not null default '#a6e51f',
  zones text[] not null default '{}',
  quota integer not null default 50 check (quota > 0),
  created_at timestamptz not null default now()
);

create table public.accreditation_imports (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  group_id uuid references public.accreditation_groups (id) on delete set null,
  file_name text not null,
  rows_total integer not null default 0,
  rows_ok integer not null default 0,
  rows_failed integer not null default 0,
  errors jsonb not null default '[]',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.accreditations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  group_id uuid not null references public.accreditation_groups (id) on delete cascade,
  import_id uuid references public.accreditation_imports (id) on delete set null,
  full_name text not null,
  company text,
  email text,
  code text not null unique,
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_at timestamptz not null default now()
);

-- ───────── Points of sale (box offices, partner kiosks, festival gates) ─────────
create table public.points_of_sale (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'box_office' check (kind in ('box_office', 'partner', 'gate')),
  city text not null,
  address text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.cashiers (
  id uuid primary key default gen_random_uuid(),
  pos_id uuid not null references public.points_of_sale (id) on delete cascade,
  name text not null,
  active boolean not null default true
);

-- Tickets allocated to a cashier from the inventory (sold at the counter, cash or card).
create table public.cashier_stock (
  id uuid primary key default gen_random_uuid(),
  cashier_id uuid not null references public.cashiers (id) on delete cascade,
  ticket_type_id uuid not null references public.ticket_types (id) on delete cascade,
  allocated integer not null check (allocated >= 0),
  sold integer not null default 0 check (sold >= 0),
  unique (cashier_id, ticket_type_id),
  check (sold <= allocated)
);

create table public.pos_sales (
  id uuid primary key default gen_random_uuid(),
  pos_id uuid not null references public.points_of_sale (id) on delete cascade,
  cashier_id uuid not null references public.cashiers (id) on delete cascade,
  ticket_type_id uuid not null references public.ticket_types (id) on delete cascade,
  quantity integer not null check (quantity > 0),
  amount_cents integer not null check (amount_cents >= 0),
  currency char(3) not null default 'RON',
  payment text not null default 'card' check (payment in ('cash', 'card')),
  sold_at timestamptz not null default now()
);

-- ───────── Marketing: promo codes (applied at checkout) ─────────
create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  kind text not null check (kind in ('percent', 'fixed')),
  value integer not null check (value > 0), -- percent (1–100) or minor units
  event_id uuid references public.events (id) on delete cascade, -- null = every event
  max_uses integer,
  uses integer not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ───────── Settlement agreements with organizers ─────────
create table public.organizer_agreements (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null unique references public.organizers (id) on delete cascade,
  commission_pct numeric(4, 2) not null default 6.0,
  fee_per_ticket_cents integer not null default 250,
  payout_schedule text not null default 'weekly' check (payout_schedule in ('weekly', 'after_event', 'monthly')),
  status text not null default 'active' check (status in ('active', 'pending', 'suspended')),
  signed_at timestamptz not null default now()
);

alter table public.ticket_templates enable row level security;
alter table public.accreditation_groups enable row level security;
alter table public.accreditation_imports enable row level security;
alter table public.accreditations enable row level security;
alter table public.points_of_sale enable row level security;
alter table public.cashiers enable row level security;
alter table public.cashier_stock enable row level security;
alter table public.pos_sales enable row level security;
alter table public.promo_codes enable row level security;
alter table public.organizer_agreements enable row level security;

create index accreditations_event_idx on public.accreditations (event_id, group_id);
create index pos_sales_pos_idx on public.pos_sales (pos_id, sold_at);
create index pos_sales_cashier_idx on public.pos_sales (cashier_id, sold_at);

-- ───────── Orders: promo discount ─────────
alter table public.orders add column if not exists discount_cents integer not null default 0 check (discount_cents >= 0);
alter table public.orders add column if not exists promo_code_id uuid references public.promo_codes (id) on delete set null;

drop function if exists public.create_pending_order(uuid, uuid, text, text, jsonb);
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
    select * into v_promo from public.promo_codes
    where upper(code) = upper(trim(p_promo)) and active
      and (event_id is null or event_id = p_event)
      and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
      and (max_uses is null or uses < max_uses);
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
    -- Stripe needs a minimum charge, so a discount never takes the total below 1.00.
    v_discount := greatest(0, least(v_subtotal - 100, case when v_promo.kind = 'percent' then (v_subtotal * v_promo.value) / 100 else v_promo.value end));
  end if;
  update public.orders set total_cents = v_subtotal - v_discount, discount_cents = v_discount where id = v_order;
  return jsonb_build_object('order_id', v_order, 'total_cents', v_subtotal - v_discount, 'discount_cents', v_discount,
                            'currency', v_currency, 'payment_intent', null, 'existing', false);
end;
$$;
revoke all on function public.create_pending_order(uuid, uuid, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.create_pending_order(uuid, uuid, text, text, jsonb, text) to service_role;

-- Count a promo use when the order is actually paid.
create or replace function public.count_promo_use()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'paid' and old.status <> 'paid' and new.promo_code_id is not null then
    update public.promo_codes set uses = uses + 1 where id = new.promo_code_id;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_count_promo on public.orders;
create trigger orders_count_promo after update of status on public.orders
  for each row execute function public.count_promo_use();

-- Admin refund (credit memo): marks the order refunded, voids its tickets and returns the
-- sold counters. Returns the ticket lines so the caller can put the stock back in Redis.
create or replace function public.refund_order(p_order_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders;
  v_lines jsonb;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.status <> 'paid' then raise exception 'only paid orders can be refunded (status %)', v_order.status; end if;

  select coalesce(jsonb_agg(jsonb_build_object('ticket_type_id', ticket_type_id, 'qty', quantity)), '[]')
    into v_lines
    from public.order_items where order_id = p_order_id and ticket_type_id is not null;

  update public.orders set status = 'refunded' where id = p_order_id;
  update public.tickets set status = 'void' where order_id = p_order_id and status in ('valid', 'transferred');
  update public.ticket_types tt set quantity_sold = greatest(0, tt.quantity_sold - (l->>'qty')::int)
    from jsonb_array_elements(v_lines) l where tt.id = (l->>'ticket_type_id')::uuid;
  return jsonb_build_object('event_id', v_order.event_id, 'user_id', v_order.user_id,
                            'payment_intent', v_order.stripe_payment_intent_id, 'lines', v_lines);
end;
$$;
revoke all on function public.refund_order(uuid) from public, anon, authenticated;
grant execute on function public.refund_order(uuid) to service_role;
