-- Social: hook tests A/B/C for Instagram reels (Christoph 14.12.2026: «Zeige mir das reel jeweils mit A voll und dann
-- … nur die neuen hooks von B und C … ich gebe dann alles zusammen frei»). Safe to run more than once.
-- Load after 20261024100000_social_made_for_kids.sql (it redefines the guard again).
--
-- A reel may carry up to two extra versions B and C: the same reel with other first seconds. A goes out normally;
-- B and C go out after A as Instagram TRIAL reels (shown to non-followers only, never graduated automatically).
--   hook_variants  [{ label: "B"|"C", path, type, hook_seconds, still?, width?, height?, duration? }] – content,
--                  frozen with the approval like the media (one approval covers A, B and C)
--   hook_results   { "B": { status, container_id, media_id, permalink, error, attempts, published_at }, … } – server only
--   hook_lock_until  one publish run at a time per post (server only)
-- Studio markers can point at a hook: studio_markers.variant ('B' | 'C', null = the reel A).

alter table public.social_posts
  add column if not exists hook_variants jsonb,
  add column if not exists hook_results jsonb,
  add column if not exists hook_lock_until timestamptz;

do $$ begin
  alter table public.social_posts add constraint social_posts_hook_variants_shape
    check (hook_variants is null or (jsonb_typeof(hook_variants) = 'array' and jsonb_array_length(hook_variants) <= 2));
exception when duplicate_object then null; end $$;

do $$ begin
  if to_regclass('public.studio_markers') is not null then
    alter table public.studio_markers add column if not exists variant text;
    begin
      alter table public.studio_markers add constraint studio_markers_variant check (variant is null or variant in ('B', 'C'));
    exception when duplicate_object then null; end;
  end if;
end $$;

create or replace function public.social_posts_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin') then return new; end if;

  if tg_op = 'INSERT' then
    if new.status <> 'draft' then raise exception 'Neue Beiträge sind immer Entwürfe.' using errcode = '42501'; end if;
    new.created_by := auth.uid();
    new.approved_at := null; new.approved_by := null; new.published_at := null;
    new.remote_container_id := null; new.remote_media_id := null; new.remote_comment_id := null; new.permalink := null;
    new.attempts := 0; new.last_error := null; new.media_deleted_at := null;
    new.first_comment_reply_status := null; new.first_comment_reply_id := null;
    new.first_comment_reply_sent_at := null; new.first_comment_reply_error := null;
    new.hook_results := null; new.hook_lock_until := null;
    return new;
  end if;

  -- the to-do note («what to do by hand») and the topic (only sorts the cockpit) stay editable in every status
  if (to_jsonb(new) - 'todo' - 'topic' - 'updated_at') = (to_jsonb(old) - 'todo' - 'topic' - 'updated_at') then return new; end if;

  -- fields only the server writes
  if (new.published_at, new.remote_container_id, new.remote_media_id, new.remote_comment_id, new.permalink, new.media_deleted_at, new.created_by, new.created_at,
      new.first_comment_reply_status, new.first_comment_reply_id, new.first_comment_reply_sent_at, new.first_comment_reply_error,
      new.hook_results, new.hook_lock_until)
     is distinct from (old.published_at, old.remote_container_id, old.remote_media_id, old.remote_comment_id, old.permalink, old.media_deleted_at, old.created_by, old.created_at,
      old.first_comment_reply_status, old.first_comment_reply_id, old.first_comment_reply_sent_at, old.first_comment_reply_error,
      old.hook_results, old.hook_lock_until) then
    raise exception 'Diese Felder setzt nur der Server.' using errcode = '42501';
  end if;
  if old.status in ('publishing', 'published') then
    raise exception 'Der Beitrag wird gerade oder wurde bereits veröffentlicht. Zum Wiederverwenden duplizieren.' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if not (   (old.status in ('draft', 'failed') and new.status in ('approved', 'cancelled'))
            or (old.status = 'approved'           and new.status in ('draft', 'cancelled'))
            or (old.status in ('cancelled', 'failed') and new.status = 'draft')) then
      raise exception 'Statuswechsel % → % ist nicht erlaubt.', old.status, new.status using errcode = '42501';
    end if;
    if new.status = 'approved' then
      if new.scheduled_at is null then raise exception 'Zum Freigeben braucht es einen Zeitpunkt.' using errcode = '23514'; end if;
      if new.first_comment_reply <> '' and btrim(new.first_comment) = '' then
        raise exception 'Eine Antwort braucht einen ersten Kommentar, unter dem sie stehen kann.' using errcode = '23514';
      end if;
      if (cardinality(new.quiz_answer) > 0) <> (cardinality(new.quiz_correct_replies) > 0) then
        raise exception 'Ein Quiz braucht Stichwörter für die richtige Lösung und mindestens eine vorbereitete Antwort.' using errcode = '23514';
      end if;
      if new.made_for_kids and (btrim(new.first_comment) <> '' or new.first_comment_reply <> '') then
        raise exception 'Videos für Kinder haben auf YouTube keine Kommentare. Ersten Kommentar und Antwort leer lassen.' using errcode = '23514';
      end if;
      if cardinality(new.quiz_answer) > 0 and btrim(new.first_comment) = '' then
        raise exception 'Ein Quiz braucht die Frage im ersten Kommentar.' using errcode = '23514';
      end if;
      if jsonb_array_length(coalesce(new.hook_variants, '[]'::jsonb)) > 0 and new.kind <> 'reel' then
        raise exception 'Hook-Tests (B, C) gibt es nur bei Reels.' using errcode = '23514';
      end if;
      new.approved_at := now(); new.approved_by := auth.uid(); new.attempts := 0; new.last_error := null;
    else
      new.approved_at := null; new.approved_by := null;
    end if;
  else
    if old.status = 'approved'
       and (new.caption, new.first_comment, new.media, new.cover_path, new.kind, new.account_id, new.scheduled_at, new.location, new.title, new.ai_generated, new.made_for_kids,
            new.first_comment_reply, new.first_comment_reply_after_hours, new.quiz_answer, new.quiz_correct_replies, new.hook_variants)
           is distinct from (old.caption, old.first_comment, old.media, old.cover_path, old.kind, old.account_id, old.scheduled_at, old.location, old.title, old.ai_generated, old.made_for_kids,
            old.first_comment_reply, old.first_comment_reply_after_hours, old.quiz_answer, old.quiz_correct_replies, old.hook_variants) then
      raise exception 'Freigegebene Beiträge zuerst zurückziehen, dann ändern.' using errcode = '42501';
    end if;
    new.approved_at := old.approved_at; new.approved_by := old.approved_by;
    new.attempts := old.attempts; new.last_error := old.last_error;
  end if;
  return new;
end $$;
