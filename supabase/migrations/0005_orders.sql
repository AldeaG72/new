-- Checkout + ticket issuing (spec section 9). Called only by the server with the service role.

-- Creates a pending order with prices read from the database — never from the browser.
-- p_items: [{"ticket_type_id": uuid, "qty": int} | {"upsell_id": uuid, "qty": int}]
create or replace function public.create_pending_order(
  p_user uuid, p_event uuid, p_reservation text, p_idempotency_key text, p_items jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_order uuid;
  v_currency char(3);
  v_total int := 0;
  r record;
begin
  -- Same idempotency key → same order (a retried request gets the same answer).
  select id into v_order from public.orders where idempotency_key = p_idempotency_key;
  if found then
    return (select jsonb_build_object('order_id', id, 'total_cents', total_cents, 'currency', currency,
                                      'payment_intent', stripe_payment_intent_id, 'existing', true)
            from public.orders where id = v_order);
  end if;

  select currency into v_currency from public.events where id = p_event;
  if v_currency is null then raise exception 'event not found'; end if;

  insert into public.orders (user_id, event_id, status, total_cents, currency, idempotency_key, reservation_id)
  values (p_user, p_event, 'pending', 0, v_currency, p_idempotency_key, p_reservation)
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

  select coalesce(sum(quantity * unit_price_cents), 0) into v_total from public.order_items where order_id = v_order;
  update public.orders set total_cents = v_total where id = v_order;
  return jsonb_build_object('order_id', v_order, 'total_cents', v_total, 'currency', v_currency,
                            'payment_intent', null, 'existing', false);
end;
$$;

-- Marks an order paid and issues its tickets exactly once. The row lock serialises duplicate
-- webhooks; the unique (order_id, seq) constraint makes double issuing impossible anyway.
create or replace function public.issue_order(p_order_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders;
  v_seq int := 0;
  v_issued int := 0;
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

  for r in
    select ticket_type_id, quantity from public.order_items
    where order_id = p_order_id and ticket_type_id is not null order by id
  loop
    for i in 1..r.quantity loop
      v_seq := v_seq + 1;
      insert into public.tickets (order_id, ticket_type_id, owner_id, seq)
      values (p_order_id, r.ticket_type_id, v_order.user_id, v_seq)
      on conflict (order_id, seq) do nothing;
      v_issued := v_issued + 1;
    end loop;
    -- Durable mirror of sales for dashboards (Redis stays the source of truth during a launch).
    update public.ticket_types set quantity_sold = least(quantity_total, quantity_sold + r.quantity)
    where id = r.ticket_type_id;
  end loop;

  return jsonb_build_object('already_paid', false, 'tickets', v_issued, 'user_id', v_order.user_id, 'event_id', v_order.event_id);
end;
$$;

revoke all on function public.create_pending_order(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.issue_order(uuid) from public, anon, authenticated;
grant execute on function public.create_pending_order(uuid, uuid, text, text, jsonb) to service_role;
grant execute on function public.issue_order(uuid) to service_role;
