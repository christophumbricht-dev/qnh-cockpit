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

-- Followers of the watched channels per day (Christoph 20.12.2026: how do they grow). competitor_channels keeps only the
-- latest number; this trigger writes each successful daily check here, so the server function stays as it is.
create table if not exists public.competitor_channel_days (
  competitor_id uuid not null references public.competitor_channels (id) on delete cascade,
  day           date not null,
  followers     bigint not null,
  posts         bigint,
  primary key (competitor_id, day)
);
alter table public.competitor_channel_days enable row level security;
revoke all on public.competitor_channel_days from anon, authenticated;
grant select on public.competitor_channel_days to authenticated;
grant select, insert, update, delete on public.competitor_channel_days to service_role;
drop policy if exists "competitor_channel_days: admins read" on public.competitor_channel_days;
create policy "competitor_channel_days: admins read" on public.competitor_channel_days for select to authenticated
  using ((select public.is_qnh_admin()));

create or replace function public.competitor_channel_day() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.subscribers is not null and new.last_checked_at is not null and new.last_error is null then
    insert into public.competitor_channel_days (competitor_id, day, followers, posts)
    values (new.id, (new.last_checked_at at time zone 'Europe/Zurich')::date, new.subscribers, new.videos)
    on conflict (competitor_id, day) do update set followers = excluded.followers, posts = excluded.posts;
  end if;
  return null;
end $$;
revoke all on function public.competitor_channel_day() from public, anon, authenticated;
drop trigger if exists competitor_channel_day on public.competitor_channels;
create trigger competitor_channel_day after insert or update of last_checked_at on public.competitor_channels
  for each row execute function public.competitor_channel_day();
-- the numbers we have today are the first day
insert into public.competitor_channel_days (competitor_id, day, followers, posts)
select id, (last_checked_at at time zone 'Europe/Zurich')::date, subscribers, videos from public.competitor_channels
where subscribers is not null and last_checked_at is not null and last_error is null
on conflict (competitor_id, day) do nothing;

-- «Wochen-Auswertung»: once a week Claude writes what the outliers have in common and what we change (npm run social -- woche)
create table if not exists public.reel_week_notes (
  week       date primary key check (extract(isodow from week) = 1),   -- the Monday
  body       text not null check (char_length(body) between 3 and 8000),   -- Markdown
  updated_at timestamptz not null default now()
);
alter table public.reel_week_notes enable row level security;
revoke all on public.reel_week_notes from anon, authenticated;
grant select, insert, update, delete on public.reel_week_notes to authenticated;
grant select, insert, update, delete on public.reel_week_notes to service_role;
drop policy if exists "reel_week_notes: admins" on public.reel_week_notes;
create policy "reel_week_notes: admins" on public.reel_week_notes for all to authenticated
  using ((select public.is_qnh_admin())) with check ((select public.is_qnh_admin()));
