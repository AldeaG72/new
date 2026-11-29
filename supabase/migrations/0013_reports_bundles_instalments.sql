-- 0013: what the admin reports need.
--   * Demographics: name, date of birth, sex and address on the profile (asked at sign-up).
--   * Bundles: a ticket type can be a group pack (one purchase = several tickets).
--   * Instalments: pay in 3 or 6 interest-free instalments, card charged automatically; the
--     tickets are held (locked) until the last one is paid. If the fan stops paying, the
--     tickets are cancelled and what was paid stays with the platform.

-- ───────── Profiles: demographics ─────────
alter table public.profiles add column if not exists first_name text;
alter table public.profiles add column if not exists last_name text;
alter table public.profiles add column if not exists birth_date date;
alter table public.profiles add column if not exists gender text;
alter table public.profiles add column if not exists address text;
do $$ begin
  alter table public.profiles add constraint profiles_gender_check check (gender is null or gender in ('female', 'male', 'other'));
exception when duplicate_object then null; end $$;

-- The new fields come from the sign-up form (user metadata). Role stays server-only, as before.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_birth date;
begin
  begin
    v_birth := nullif(v_meta ->> 'birth_date', '')::date;
  exception when others then v_birth := null;
  end;
  if v_birth is not null and (v_birth > current_date or v_birth < date '1900-01-01') then v_birth := null; end if;

  insert into public.profiles (id, display_name, role, avatar_url, is_demo, first_name, last_name, birth_date, gender, address, city)
  values (
    new.id,
    left(coalesce(nullif(trim(v_meta ->> 'display_name'), ''), split_part(coalesce(new.email, ''), '@', 1)), 60),
    case new.raw_app_meta_data ->> 'role'
      when 'organizer' then 'organizer'::public.user_role
      when 'admin' then 'admin'::public.user_role
      when 'staff' then 'staff'::public.user_role
      else 'fan'::public.user_role end,
    v_meta ->> 'avatar_url',
    coalesce((new.raw_app_meta_data ->> 'is_demo')::boolean, (v_meta ->> 'is_demo')::boolean, false),
    left(nullif(trim(v_meta ->> 'first_name'), ''), 60),
    left(nullif(trim(v_meta ->> 'last_name'), ''), 60),
    v_birth,
    case when v_meta ->> 'gender' in ('female', 'male', 'other') then v_meta ->> 'gender' end,
    left(nullif(trim(v_meta ->> 'address'), ''), 200),
    left(nullif(trim(v_meta ->> 'city'), ''), 60)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ───────── Bundles ─────────
-- One unit of a bundle type = bundle_size tickets. Stock (quantity_total / quantity_sold) and
-- the per-order quantity count bundles; issuing creates bundle_size tickets per unit.
alter table public.ticket_types add column if not exists bundle_size integer not null default 1;
do $$ begin
  alter table public.ticket_types add constraint ticket_types_bundle_size_check check (bundle_size between 1 and 10);
exception when duplicate_object then null; end $$;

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
  v_size int;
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
    select i.ticket_type_id, i.quantity, i.unit_price_cents, tt.bundle_size
    from public.order_items i join public.ticket_types tt on tt.id = i.ticket_type_id
    where i.order_id = p_order_id order by i.id
  loop
    v_size := greatest(1, r.bundle_size);
    for i in 1..(r.quantity * v_size) loop
      v_seq := v_seq + 1;
      insert into public.tickets (order_id, ticket_type_id, owner_id, seq, paid_cents)
      values (p_order_id, r.ticket_type_id, v_order.user_id, v_seq, round(r.unit_price_cents * v_ratio / v_size)::int)
      on conflict (order_id, seq) do nothing;
      v_issued := v_issued + 1;
    end loop;
    update public.ticket_types set quantity_sold = least(quantity_total, quantity_sold + r.quantity)
    where id = r.ticket_type_id;
  end loop;

  return jsonb_build_object('already_paid', false, 'tickets', v_issued, 'user_id', v_order.user_id, 'event_id', v_order.event_id);
end;
$$;

-- ───────── Instalments ─────────
create table if not exists public.instalment_plans (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  instalments integer not null check (instalments in (3, 6)),
  total_cents integer not null check (total_cents > 0),
  currency char(3) not null,
  stripe_customer_id text,
  stripe_payment_method_id text,
  -- pending: first instalment not paid yet · active: paying · completed · defaulted · canceled
  status text not null default 'pending' check (status in ('pending', 'active', 'completed', 'defaulted', 'canceled')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  defaulted_at timestamptz
);
create index if not exists instalment_plans_status_idx on public.instalment_plans (status);

create table if not exists public.instalment_payments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.instalment_plans (id) on delete cascade,
  seq integer not null check (seq between 1 and 6),
  amount_cents integer not null check (amount_cents > 0),
  due_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'paid', 'failed')),
  attempts integer not null default 0,
  last_attempt_at timestamptz,
  paid_at timestamptz,
  stripe_payment_intent_id text,
  last_error text,
  unique (plan_id, seq)
);
create index if not exists instalment_payments_due_idx on public.instalment_payments (status, due_at);

alter table public.instalment_plans enable row level security;
alter table public.instalment_payments enable row level security;
-- A fan reads their own plan and its schedule (the wallet shows the progress); writes are server-only.
drop policy if exists "own instalment plans" on public.instalment_plans;
create policy "own instalment plans" on public.instalment_plans for select to authenticated using (user_id = auth.uid());
drop policy if exists "own instalment payments" on public.instalment_payments;
create policy "own instalment payments" on public.instalment_payments for select to authenticated
  using (exists (select 1 from public.instalment_plans p where p.id = plan_id and p.user_id = auth.uid()));
revoke insert, update, delete on public.instalment_plans, public.instalment_payments from anon, authenticated;

/** The schedule: equal instalments 30 days apart; the rounding remainder goes on the first. */
create or replace function public.create_instalment_plan(p_order_id uuid, p_instalments integer)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders;
  v_plan public.instalment_plans;
  v_base int;
  v_first int;
  v_start timestamptz;
  v_event_start timestamptz;
begin
  if p_instalments not in (3, 6) then raise exception 'instalments_invalid'; end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;

  select * into v_plan from public.instalment_plans where order_id = p_order_id;
  if found then
    if v_plan.instalments <> p_instalments or v_plan.total_cents <> v_order.total_cents then
      raise exception 'instalments_mismatch';
    end if;
    return jsonb_build_object('plan_id', v_plan.id, 'first_cents',
      (select amount_cents from public.instalment_payments where plan_id = v_plan.id and seq = 1), 'existing', true);
  end if;
  if v_order.status <> 'pending' then raise exception 'order not pending'; end if;

  -- The last instalment has to land at least 7 days before the event.
  select starts_at into v_event_start from public.events where id = v_order.event_id;
  v_start := now();
  if v_start + make_interval(days => 30 * (p_instalments - 1)) > v_event_start - interval '7 days' then
    raise exception 'instalments_too_late';
  end if;
  if v_order.total_cents < p_instalments * 100 then raise exception 'instalments_amount_too_small'; end if;

  v_base := v_order.total_cents / p_instalments;
  v_first := v_order.total_cents - v_base * (p_instalments - 1);
  insert into public.instalment_plans (order_id, user_id, instalments, total_cents, currency)
  values (p_order_id, v_order.user_id, p_instalments, v_order.total_cents, v_order.currency)
  returning * into v_plan;
  insert into public.instalment_payments (plan_id, seq, amount_cents, due_at)
  select v_plan.id, s, case when s = 1 then v_first else v_base end, v_start + make_interval(days => 30 * (s - 1))
  from generate_series(1, p_instalments) s;
  return jsonb_build_object('plan_id', v_plan.id, 'first_cents', v_first, 'existing', false);
end;
$$;

/** Record a successful instalment (safe to call twice). Returns the plan's state afterwards. */
create or replace function public.record_instalment_paid(p_plan_id uuid, p_seq integer, p_payment_intent text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_plan public.instalment_plans;
  v_left int;
begin
  select * into v_plan from public.instalment_plans where id = p_plan_id for update;
  if not found then raise exception 'plan not found'; end if;
  if v_plan.status in ('defaulted', 'canceled') then
    return jsonb_build_object('status', v_plan.status, 'late', true);
  end if;
  update public.instalment_payments
     set status = 'paid', paid_at = coalesce(paid_at, now()), stripe_payment_intent_id = coalesce(p_payment_intent, stripe_payment_intent_id),
         last_error = null, attempts = attempts + case when status = 'paid' then 0 else 1 end, last_attempt_at = now()
   where plan_id = p_plan_id and seq = p_seq;
  select count(*) into v_left from public.instalment_payments where plan_id = p_plan_id and status <> 'paid';
  if v_left = 0 then
    update public.instalment_plans set status = 'completed', completed_at = coalesce(completed_at, now()) where id = p_plan_id;
    return jsonb_build_object('status', 'completed', 'left', 0, 'order_id', v_plan.order_id, 'user_id', v_plan.user_id);
  end if;
  update public.instalment_plans set status = 'active' where id = p_plan_id and status = 'pending';
  return jsonb_build_object('status', 'active', 'left', v_left, 'order_id', v_plan.order_id, 'user_id', v_plan.user_id);
end;
$$;

/**
 * The fan stopped paying: the plan defaults, the tickets are cancelled and go back on sale,
 * and everything paid so far stays with the platform (it is not refunded).
 */
create or replace function public.default_instalment_plan(p_plan_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_plan public.instalment_plans;
  v_order public.orders;
  v_lines jsonb;
  v_kept int;
begin
  select * into v_plan from public.instalment_plans where id = p_plan_id for update;
  if not found then raise exception 'plan not found'; end if;
  select coalesce(sum(amount_cents), 0) into v_kept from public.instalment_payments where plan_id = p_plan_id and status = 'paid';
  if v_plan.status in ('defaulted', 'completed', 'canceled') then
    return jsonb_build_object('status', v_plan.status, 'already', true, 'kept_cents', v_kept, 'lines', '[]'::jsonb);
  end if;
  select * into v_order from public.orders where id = v_plan.order_id for update;

  select coalesce(jsonb_agg(jsonb_build_object('ticket_type_id', ticket_type_id, 'qty', quantity)), '[]')
    into v_lines from public.order_items where order_id = v_order.id and ticket_type_id is not null;

  update public.instalment_plans set status = 'defaulted', defaulted_at = now() where id = p_plan_id;
  update public.instalment_payments set status = 'failed' where plan_id = p_plan_id and status = 'scheduled';
  if v_order.status = 'paid' then
    update public.tickets set status = 'void' where order_id = v_order.id and status in ('valid', 'transferred');
    update public.ticket_types tt set quantity_sold = greatest(0, tt.quantity_sold - (l->>'qty')::int)
      from jsonb_array_elements(v_lines) l where tt.id = (l->>'ticket_type_id')::uuid;
  else
    v_lines := '[]'::jsonb; -- nothing was issued, nothing to put back
  end if;
  update public.orders set status = 'failed', last_error = 'instalments_defaulted' where id = v_order.id;
  return jsonb_build_object('status', 'defaulted', 'already', false, 'kept_cents', v_kept, 'lines', v_lines,
                            'event_id', v_order.event_id, 'user_id', v_order.user_id, 'order_id', v_order.id);
end;
$$;

/** A failed charge: after the third failed attempt on the same instalment the plan defaults. */
create or replace function public.record_instalment_failed(p_plan_id uuid, p_seq integer, p_error text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_attempts int;
begin
  update public.instalment_payments
     set attempts = attempts + 1, last_attempt_at = now(), last_error = left(p_error, 300)
   where plan_id = p_plan_id and seq = p_seq and status = 'scheduled'
  returning attempts into v_attempts;
  if v_attempts is null then return jsonb_build_object('status', 'ignored'); end if;
  if v_attempts >= 3 then
    return public.default_instalment_plan(p_plan_id) || jsonb_build_object('attempts', v_attempts);
  end if;
  return jsonb_build_object('status', 'retry', 'attempts', v_attempts);
end;
$$;

-- Tickets of a plan that isn't fully paid are held: no QR, no scan, no resale, no gift.
create or replace function public.ticket_is_locked(p_ticket uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.resale_listings where ticket_id = p_ticket and status in ('active', 'reserved'))
      or exists (select 1 from public.ticket_gifts where ticket_id = p_ticket and status = 'pending')
      or exists (select 1 from public.tickets k join public.instalment_plans p on p.order_id = k.order_id
                 where k.id = p_ticket and p.status <> 'completed');
$$;

revoke all on function public.create_instalment_plan(uuid, integer), public.record_instalment_paid(uuid, integer, text),
  public.default_instalment_plan(uuid), public.record_instalment_failed(uuid, integer, text), public.issue_order(uuid)
  from public, anon, authenticated;
grant execute on function public.create_instalment_plan(uuid, integer), public.record_instalment_paid(uuid, integer, text),
  public.default_instalment_plan(uuid), public.record_instalment_failed(uuid, integer, text), public.issue_order(uuid)
  to service_role;
