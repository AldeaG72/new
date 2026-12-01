-- Security audit (2026-12-01), finding 3: the "owner update" policy had no column limit, so an
-- organizer could set verified = true (the badge on their events) or rename themselves through
-- the Data API with their own session. Verification, name and slug are now platform-only;
-- the owner keeps the profile texts and the logo. (Column grants replace the table grant:
-- a column-level revoke would not override it.)
revoke update on public.organizers from authenticated;
grant update (bio, bio_ro, logo_url) on public.organizers to authenticated;
