-- «Leitstand» (Christoph 20.12.2026): the state of all Claude chats, skills, notes and routines of the gaming PC.
-- One row per computer, overwritten every 5 minutes by scripts/leitstand.mjs (Windows task «QNH Studio-Lauf»).
-- Private: titles and reports of chats, so admins only. Safe to run more than once.
create table if not exists public.leitstand (
  machine    text primary key check (machine ~ '^[a-z0-9-]{2,24}$'),
  data       jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 400000),
  updated_at timestamptz not null default now()
);
alter table public.leitstand enable row level security;
revoke all on public.leitstand from anon, authenticated;
grant select, insert, update on public.leitstand to authenticated;
grant select, insert, update, delete on public.leitstand to service_role;
drop policy if exists "leitstand: admins" on public.leitstand;
create policy "leitstand: admins" on public.leitstand for all to authenticated
  using ((select public.is_qnh_admin())) with check ((select public.is_qnh_admin()));
