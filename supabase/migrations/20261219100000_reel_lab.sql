-- Social «Reel-Labor» (Christoph 19.12.2026: «full scale … alles analysieren und unsere Reels stetig verbessern,
-- Ziel 1 Million Viewer pro Reel»). Safe to run more than once. Needs 20261030100000_competitors.sql.
--
-- 1. «Konkurrenz» also watches Instagram accounts: competitor_channels.platform. social-publish reads their public
--    posts with Business Discovery (the Facebook token of «Bei anderen», read only): likes and comments per post and
--    day into competitor_video_days (Instagram gives no views of other accounts, so views stay null).
-- 2. reel_lessons: what we learned (from our own numbers, from other channels, from Christoph's marks) and whether a
--    test confirmed it. Claude writes them (npm run social -- lektion …), Christoph sees and judges them in the cockpit.

alter table public.competitor_channels add column if not exists platform text not null default 'youtube';
alter table public.competitor_channels drop constraint if exists competitor_channels_platform_check;
alter table public.competitor_channels add constraint competitor_channels_platform_check check (platform in ('youtube', 'instagram'));
alter table public.competitor_channels drop constraint if exists competitor_channels_handle_check;
alter table public.competitor_channels add constraint competitor_channels_handle_check check (
  (platform = 'youtube' and handle ~ '^(@[A-Za-z0-9._-]{3,30}|UC[A-Za-z0-9_-]{22})$')
  or (platform = 'instagram' and handle ~ '^@[a-z0-9._]{1,30}$'));
alter table public.competitor_channels drop constraint if exists competitor_channels_handle_key;
create unique index if not exists competitor_channels_platform_handle on public.competitor_channels (platform, handle);
grant insert (platform) on public.competitor_channels to authenticated;

alter table public.competitor_videos add column if not exists permalink text check (permalink is null or (permalink ~ '^https://www\.instagram\.com/' and char_length(permalink) <= 300));
alter table public.competitor_videos drop constraint if exists competitor_videos_video_id_check;
alter table public.competitor_videos add constraint competitor_videos_video_id_check check (video_id ~ '^[A-Za-z0-9_-]{5,30}$');

create table if not exists public.reel_lessons (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  source     text not null default 'eigene' check (source in ('eigene', 'konkurrenz', 'christoph', 'test')),
  title      text not null check (char_length(title) between 3 and 160),
  body       text not null default '' check (char_length(body) <= 2000),
  evidence   text not null default '' check (char_length(evidence) <= 500),    -- numbers or a link that back it
  status     text not null default 'neu' check (status in ('neu', 'im_test', 'bestaetigt', 'verworfen')),
  updated_at timestamptz not null default now()
);
create index if not exists reel_lessons_created on public.reel_lessons (created_at desc);

alter table public.reel_lessons enable row level security;
revoke all on public.reel_lessons from anon, authenticated;
grant select, insert, update, delete on public.reel_lessons to authenticated;
grant select, insert, update, delete on public.reel_lessons to service_role;
drop policy if exists "reel_lessons: admins" on public.reel_lessons;
create policy "reel_lessons: admins" on public.reel_lessons for all to authenticated
  using ((select public.is_qnh_admin())) with check ((select public.is_qnh_admin()));

-- the first Instagram channels (Christoph 19.12.2026)
insert into public.competitor_channels (platform, handle, note) values
  ('instagram', '@piloteautrement', 'Erklär-Reels Airliner, 540k Follower, seit Nov. 2026 eigene Reels'),
  ('instagram', '@finalbrief', 'IFR und Systeme, Quiz-Format «Can you read …?»')
on conflict (platform, handle) do nothing;
