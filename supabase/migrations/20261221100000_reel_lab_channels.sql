-- Social → «Reel-Labor» for every channel of ours, not only Leeside Lab (Christoph 20.12.2026). Safe to run more than once.
-- Needs 20261219100000_reel_lab.sql and 20261220200000_reel_rules.sql. A channel is «app/platform», as in the studio.

-- whom we watch an account for; empty = the channel it was first collected for (src/social/lab.js, watchedFor)
alter table public.competitor_channels add column if not exists channels text[] not null default '{}';
alter table public.competitor_channels drop constraint if exists competitor_channels_channels_check;
alter table public.competitor_channels add constraint competitor_channels_channels_check check (
  cardinality(channels) <= 12 and array_position(channels, null) is null
  and array_to_string(channels, ',') ~ '^([a-z0-9-]{2,30}/(instagram|youtube|facebook)(,[a-z0-9-]{2,30}/(instagram|youtube|facebook))*)?$');
grant insert (channels), update (channels) on public.competitor_channels to authenticated;

-- lessons and week notes belong to one channel; what is there today is Leeside Lab
alter table public.reel_lessons add column if not exists channel text not null default 'leesidelab/instagram';
alter table public.reel_lessons drop constraint if exists reel_lessons_channel_check;
alter table public.reel_lessons add constraint reel_lessons_channel_check check (channel ~ '^[a-z0-9-]{2,30}/(instagram|youtube|facebook)$');

alter table public.reel_week_notes add column if not exists channel text not null default 'leesidelab/instagram';
alter table public.reel_week_notes drop constraint if exists reel_week_notes_channel_check;
alter table public.reel_week_notes add constraint reel_week_notes_channel_check check (channel ~ '^[a-z0-9-]{2,30}/(instagram|youtube|facebook)$');
alter table public.reel_week_notes drop constraint if exists reel_week_notes_pkey;
alter table public.reel_week_notes add constraint reel_week_notes_pkey primary key (channel, week);
