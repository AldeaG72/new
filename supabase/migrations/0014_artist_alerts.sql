-- 0014: following an artist means hearing about their new shows. When an organizer adds an
-- artist to an event, every follower gets an in-app reminder (source 'artist') and an email.
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.event_reminders'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%source%';
  if c is not null then execute format('alter table public.event_reminders drop constraint %I', c); end if;
  alter table public.event_reminders add constraint event_reminders_source_check check (source in ('fan', 'organizer', 'artist'));
end $$;
