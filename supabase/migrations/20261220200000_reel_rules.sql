-- Social → «Reel-Labor»: the current reel rules to read in the cockpit (Christoph 20.12.2026). Safe to run more than
-- once. One row per rule file; the files in C:\QNH\03_Social stay the source, `npm run social -- regeln` copies them.
create table if not exists public.reel_rules (
  slug       text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  position   int not null default 0,
  title      text not null check (char_length(title) between 3 and 120),
  body       text not null check (char_length(body) <= 300000),   -- Markdown
  updated_at timestamptz not null default now()
);
alter table public.reel_rules enable row level security;
revoke all on public.reel_rules from anon, authenticated;
grant select, insert, update, delete on public.reel_rules to authenticated;
grant select, insert, update, delete on public.reel_rules to service_role;
drop policy if exists "reel_rules: admins" on public.reel_rules;
create policy "reel_rules: admins" on public.reel_rules for all to authenticated
  using ((select public.is_qnh_admin())) with check ((select public.is_qnh_admin()));

-- «Heute kommentieren» (Reel-Labor): which posts of other accounts Christoph has commented on or left out. He comments
-- by hand in the Instagram app, nothing is sent from here.
create table if not exists public.reel_comment_log (
  video_id   text primary key check (char_length(video_id) between 1 and 80),
  status     text not null default 'done' check (status in ('done', 'skipped')),
  created_at timestamptz not null default now()
);
alter table public.reel_comment_log enable row level security;
revoke all on public.reel_comment_log from anon, authenticated;
grant select, insert, update, delete on public.reel_comment_log to authenticated;
grant select, insert, update, delete on public.reel_comment_log to service_role;
drop policy if exists "reel_comment_log: admins" on public.reel_comment_log;
create policy "reel_comment_log: admins" on public.reel_comment_log for all to authenticated
  using ((select public.is_qnh_admin())) with check ((select public.is_qnh_admin()));
