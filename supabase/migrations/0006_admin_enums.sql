-- Platform administrator role and a "void" ticket state (admin cancels / refunds).
-- Kept alone: new enum values can't be used in the same transaction that adds them.
alter type public.user_role add value if not exists 'admin';
alter type public.ticket_status add value if not exists 'void';
