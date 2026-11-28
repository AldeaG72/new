-- One-click demo for evaluators: every click on "Enter as demo fan" gets a private copy of the
-- template demo fan (city, genres, 12 friends, follows, tickets already bought). Separate copies
-- mean evaluators never share the per-person ticket limit or see each other's purchases.
-- The demo organizer stays a single shared account (its 14-day sales history is the same for all).
-- Visitor accounts are removed by the daily reset (seed_demo).

create or replace function public.create_demo_fan(p_password text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_template constant uuid := 'd0000000-0000-4000-8000-00000000fa01';
  v_id uuid := gen_random_uuid();
  v_email text := 'fan-' || substr(replace(v_id::text, '-', ''), 1, 12) || '@visitors.pulse.test';
  v_now timestamptz := now();
  v_order uuid;
  r record;
begin
  if p_password is null or length(p_password) < 16 then
    raise exception 'create_demo_fan: password too short';
  end if;
  if not exists (select 1 from public.profiles where id = v_template) then
    raise exception 'create_demo_fan: template demo fan missing (run seed_demo)';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  select '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
         extensions.crypt(p_password, extensions.gen_salt('bf')), v_now,
         '{"provider":"email","providers":["email"]}',
         jsonb_build_object('display_name', t.display_name, 'role', 'fan', 'is_demo', true),
         v_now, v_now, '', '', '', ''
  from public.profiles t where t.id = v_template;

  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
          'email', v_now, v_now, v_now);

  -- Profile (created by the on_auth_user_created trigger) takes the template's preferences.
  update public.profiles p
     set city = t.city, favorite_genres = t.favorite_genres, share_attendance = t.share_attendance, onboarded = true
    from public.profiles t
   where t.id = v_template and p.id = v_id;

  insert into public.friendships (user_id, friend_id)
  select v_id, friend_id from public.friendships where user_id = v_template;

  insert into public.follows (user_id, target_type, target_id)
  select v_id, target_type, target_id from public.follows where user_id = v_template;

  -- Copy the template's paid orders and tickets (pre-existing purchases in the demo story).
  for r in select * from public.orders where user_id = v_template and status = 'paid' loop
    v_order := gen_random_uuid();
    insert into public.orders (id, user_id, event_id, status, total_cents, currency, created_at, paid_at)
    values (v_order, v_id, r.event_id, r.status, r.total_cents, r.currency, r.created_at, r.paid_at);
    insert into public.order_items (order_id, ticket_type_id, upsell_id, quantity, unit_price_cents)
    select v_order, ticket_type_id, upsell_id, quantity, unit_price_cents from public.order_items where order_id = r.id;
    insert into public.tickets (order_id, ticket_type_id, owner_id, seq, status, issued_at, used_at)
    select v_order, ticket_type_id, v_id, seq, status, issued_at, used_at from public.tickets where order_id = r.id;
  end loop;

  return v_id;
end;
$$;

revoke all on function public.create_demo_fan(text) from public, anon, authenticated;
grant execute on function public.create_demo_fan(text) to service_role;
