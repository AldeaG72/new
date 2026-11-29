-- Artist photos come only from freely licensed sources (e.g. Wikimedia Commons) and are always
-- shown with their author, license and a link to the original.
alter table public.artists add column if not exists image_credit text;
alter table public.artists add column if not exists image_source text;
