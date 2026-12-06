-- Instagram text limit in the database (Christoph 6.12.2026: «schaue, dass in zukunft immer korrekt ist»).
-- Safe to run more than once. Needs 20261013100000_social.sql.
--
-- Instagram takes at most 2'200 characters (char_length counts code points, like Instagram) and 30 hashtags, in the
-- caption and in the first comment. On 6.12.2026 an approved reel with 2'259 characters failed twice (2207010); its text
-- had been made longer after the approval. The cockpit checks before approving, social-publish checks before sending;
-- this trigger also stops every other way (a script, a chat writing to the table): a post cannot BECOME approved with
-- a text that is too long, and the text of an approved post cannot grow over the limit. Other status changes
-- (publishing, published, failed) are never blocked, so a post that is already too long can always fail cleanly.

create or replace function public.social_posts_text_limit()
returns trigger language plpgsql set search_path = '' as $$
declare
  ig boolean;
begin
  if new.status <> 'approved' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'approved'
     and new.caption is not distinct from old.caption and new.first_comment is not distinct from old.first_comment then
    return new;
  end if;
  select a.platform = 'instagram' into ig from public.social_accounts a where a.id = new.account_id;
  if not coalesce(ig, false) then return new; end if;
  if char_length(coalesce(new.caption, '')) > 2200 then
    raise exception 'Text ist % Zeichen lang, Instagram nimmt höchstens 2''200.', char_length(new.caption) using errcode = '23514';
  end if;
  if char_length(coalesce(new.first_comment, '')) > 2200 then
    raise exception 'Erster Kommentar ist % Zeichen lang, Instagram nimmt höchstens 2''200.', char_length(new.first_comment) using errcode = '23514';
  end if;
  if regexp_count(coalesce(new.caption, ''), '#[[:alnum:]_]+') > 30 or regexp_count(coalesce(new.first_comment, ''), '#[[:alnum:]_]+') > 30 then
    raise exception 'Mehr als 30 Hashtags, Instagram nimmt höchstens 30.' using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists social_posts_text_limit on public.social_posts;
create trigger social_posts_text_limit before insert or update on public.social_posts
  for each row execute function public.social_posts_text_limit();
