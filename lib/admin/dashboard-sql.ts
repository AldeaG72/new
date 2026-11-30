// SQL behind the admin dashboard (shared with scripts/db/check-local.mjs, which runs it).
import { EUR_TO_RON } from "../reports/shared";

// $1 = selected event ids (null: all events). Money actually collected, in RON: card orders paid
// in full, every instalment paid so far (an instalment order counts as it is paid), and POS sales.
const COLLECTED = `
  with card as (
    select o.paid_at ts, o.event_id, case when o.currency = 'EUR' then o.total_cents * ${EUR_TO_RON} else o.total_cents end ron
    from public.orders o left join public.instalment_plans p on p.order_id = o.id
    where o.status = 'paid' and p.id is null and ($1::uuid[] is null or o.event_id = any($1::uuid[]))
  ), inst as (
    select x.paid_at ts, o.event_id, case when pl.currency = 'EUR' then x.amount_cents * ${EUR_TO_RON} else x.amount_cents end ron
    from public.instalment_payments x join public.instalment_plans pl on pl.id = x.plan_id join public.orders o on o.id = pl.order_id
    where x.status = 'paid' and ($1::uuid[] is null or o.event_id = any($1::uuid[]))
  ), online as (select ts, event_id, ron from card union all select ts, event_id, ron from inst),
  pos as (
    select s.sold_at ts, tt.event_id, case when s.currency = 'EUR' then s.amount_cents * ${EUR_TO_RON} else s.amount_cents end ron
    from public.pos_sales s join public.ticket_types tt on tt.id = s.ticket_type_id
    where ($1::uuid[] is null or tt.event_id = any($1::uuid[]))
  )`;
/** A Bucharest calendar range: $a = first day, $b = last day (both inclusive; null = open). */
const inRange = (col: string, a: number, b: number) =>
  `${col} >= coalesce(($${a}::date)::timestamp at time zone 'Europe/Bucharest', '-infinity') and ${col} < coalesce((($${b}::date) + 1)::timestamp at time zone 'Europe/Bucharest', 'infinity')`;
const localDay = (col: string) => `(${col} at time zone 'Europe/Bucharest')::date`;


export const DASH_SQL = [
  `${COLLECTED}
        select
          (select coalesce(sum(ron), 0) from online where ${inRange("ts", 2, 3)}) as online,
          (select coalesce(sum(ron), 0) from pos where ${inRange("ts", 2, 3)}) as pos,
          (select coalesce(sum(ron), 0) from online where $4::date is not null and ${inRange("ts", 4, 5)}) as online_prev,
          (select coalesce(sum(ron), 0) from pos where $4::date is not null and ${inRange("ts", 4, 5)}) as pos_prev,
          (select coalesce(sum(ron), 0) from online) + (select coalesce(sum(ron), 0) from pos) as total`,
  `${COLLECTED}, days as (
          select d::date as day from generate_series(
            coalesce($2::date, (select min(${localDay("ts")}) from (select ts from online union all select ts from pos) x), ${localDay("now()")}),
            coalesce($3::date, ${localDay("now()")}), interval '1 day') d
        )
        select days.day::text as day,
          (select coalesce(sum(ron), 0) from online where ${localDay("ts")} = days.day) as online,
          (select coalesce(sum(ron), 0) from pos where ${localDay("ts")} = days.day) as pos,
          (select coalesce(json_object_agg(event_id, ron), '{}') from (
             select event_id, sum(ron) ron from (select event_id, ron, ts from online union all select event_id, ron, ts from pos) y
             where ${localDay("ts")} = days.day and $1::uuid[] is not null group by event_id) z) as by_event
        from days order by days.day`,
  `select
          (select count(*)::int from public.orders o where o.status = 'paid' and ($1::uuid[] is null or o.event_id = any($1::uuid[])) and ${inRange("o.paid_at", 2, 3)}) orders,
          (select count(*)::int from public.orders o where $4::date is not null and o.status = 'paid' and ($1::uuid[] is null or o.event_id = any($1::uuid[])) and ${inRange("o.paid_at", 4, 5)}) orders_prev,
          (select count(*)::int from public.tickets k join public.ticket_types tt on tt.id = k.ticket_type_id where k.status in ('valid', 'used') and ($1::uuid[] is null or tt.event_id = any($1::uuid[])) and ${inRange("k.issued_at", 2, 3)}) tickets,
          (select count(*)::int from public.tickets k join public.ticket_types tt on tt.id = k.ticket_type_id where $4::date is not null and k.status in ('valid', 'used') and ($1::uuid[] is null or tt.event_id = any($1::uuid[])) and ${inRange("k.issued_at", 4, 5)}) tickets_prev,
          (select coalesce(sum(case when pl.currency = 'EUR' then x.amount_cents * ${EUR_TO_RON}::numeric else x.amount_cents end), 0)::bigint
             from public.instalment_payments x join public.instalment_plans pl on pl.id = x.plan_id join public.orders o on o.id = pl.order_id
            where pl.status = 'active' and x.status = 'scheduled' and ($1::uuid[] is null or o.event_id = any($1::uuid[]))) instalments_due,
          (select count(distinct pl.id)::int from public.instalment_plans pl join public.instalment_payments x on x.plan_id = pl.id join public.orders o on o.id = pl.order_id
            where pl.status = 'active' and x.status = 'scheduled' and x.due_at < now() and x.attempts > 0 and ($1::uuid[] is null or o.event_id = any($1::uuid[]))) instalments_behind,
          (select count(*)::int from public.events where status = 'on_sale') on_sale,
          (select count(*)::int from public.organizers) organizers,
          (select count(*)::int from public.profiles where role = 'fan') fans,
          (select count(*)::int from public.orders where status = 'refunded') refunds,
          (select count(*)::int from public.waitlist_entries where status in ('waiting', 'offered')) waitlist`,
  `${COLLECTED}, money as (
          select event_id, sum(ron) ron from (select event_id, ron, ts from online union all select event_id, ron, ts from pos) y
          where ${inRange("ts", 2, 3)} group by event_id
        )
        select e.id, e.title, e.slug, e.starts_at, e.status::text status, coalesce(v.city, '—') city, coalesce(v.capacity, 0) capacity,
               coalesce(m.ron, 0) collected,
               (select count(*)::int from public.tickets k join public.ticket_types tt on tt.id = k.ticket_type_id where tt.event_id = e.id and k.status in ('valid', 'used')) tickets,
               (select count(*)::int from public.orders o where o.event_id = e.id and o.status = 'paid' and ${inRange("o.paid_at", 2, 3)}) orders
        from public.events e left join public.venues v on v.id = e.venue_id left join money m on m.event_id = e.id
        where ($1::uuid[] is not null and e.id = any($1::uuid[])) or ($1::uuid[] is null and m.ron > 0)
        order by coalesce(m.ron, 0) desc limit 10`,
  `select o.id, o.paid_at, o.total_cents, o.currency, o.status, e.title, p.display_name, pl.instalments
         from public.orders o join public.events e on e.id = o.event_id join public.profiles p on p.id = o.user_id
         left join public.instalment_plans pl on pl.order_id = o.id
         where o.status in ('paid', 'refunded') and ($1::uuid[] is null or o.event_id = any($1::uuid[])) and ${inRange("o.paid_at", 2, 3)}
         order by o.paid_at desc nulls last limit 8`,
];
