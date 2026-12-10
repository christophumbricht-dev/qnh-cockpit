-- Instagram numbers per post over time (Christoph 10.12.2026: snapshots at 0, 1, 2, 3, 6, 12, 24, 48 h after posting,
-- then daily). One row per media item and slot (hours after posting); age_min is the real age when it was taken.
-- Written by social-publish (op "snapshots", service_role, cron every 15 min), read by admins (cockpit «Statistik»,
-- npm run social -- stats). Safe to run more than once. Needs 20261019120000_social_stats.sql.

create table if not exists public.social_media_snapshots (
  media_id   text not null check (media_id ~ '^[0-9]{5,40}$'),
  slot_h     int  not null check (slot_h >= 0),
  account_id uuid not null references public.social_accounts (id) on delete cascade,
  kind       text not null default 'FEED',
  posted_at  timestamptz not null,
  taken_at   timestamptz not null,
  age_min    int  not null,
  permalink  text,
  caption    text not null default '',
  metrics    jsonb not null default '{}'::jsonb,
  primary key (media_id, slot_h)
);
create index if not exists social_media_snapshots_account_posted on public.social_media_snapshots (account_id, posted_at);

alter table public.social_media_snapshots enable row level security;
revoke all on public.social_media_snapshots from anon, authenticated;
grant select on public.social_media_snapshots to authenticated;
grant select, insert, update, delete on public.social_media_snapshots to service_role;
drop policy if exists "social_media_snapshots: admins read" on public.social_media_snapshots;
create policy "social_media_snapshots: admins read" on public.social_media_snapshots for select to authenticated using ((select public.is_qnh_admin()));

-- every 15 minutes, a few minutes after the quarter so it does not run together with the comments job
select cron.schedule('social-snapshots', '7,22,37,52 * * * *', $$ select public.social_call('snapshots') $$);
