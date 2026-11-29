-- New enum values must be committed before they are used, so they live in their own migration.
alter type public.event_status add value if not exists 'canceled';
alter type public.user_role add value if not exists 'staff';
