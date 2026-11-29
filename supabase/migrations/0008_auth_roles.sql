-- Roles come only from app metadata, which only the server (service role) can write.
-- User metadata is editable by the user at sign-up (public auth API), so it must never
-- decide whether an account is an organizer or an administrator.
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
      else 'fan'::public.user_role end,
    new.raw_user_meta_data ->> 'avatar_url',
    coalesce((new.raw_app_meta_data ->> 'is_demo')::boolean, (new.raw_user_meta_data ->> 'is_demo')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Accounts that got an elevated role only through user metadata (not the seeded demo
-- accounts, which also carry it in app metadata after this release) go back to fan.
update public.profiles p
set role = 'fan'
from auth.users u
where u.id = p.id
  and p.role in ('organizer', 'admin')
  and coalesce(u.raw_app_meta_data ->> 'role', '') <> p.role::text
  and u.email not like '%@demo.pulse.test';
