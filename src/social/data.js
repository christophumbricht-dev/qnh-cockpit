// Social posts in the QNH Core project. All rules (admins only, nothing approves itself) are enforced by
// the database (supabase/migrations/…_social.sql); this file only talks to it.
import { DEMO, client } from "../api.js";
import { QNH } from "../apps.js";
import * as demo from "./demo.js";
import { HOME, watchedBy, watchedFor } from "./lab.js";

const BUCKET = "social-media";
const sb = () => client(QNH);
const must = (r, what) => { if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, what }); return r.data; };

export const socialConfigured = () => DEMO || Boolean(QNH.url && QNH.anonKey);

// all posts that are not cancelled, in pages (a fixed limit of 300 hid older posts once the placeholders for
// months ahead came in, 27.10.2026). The rows are small; media are only paths.
const PAGE = 1000;
async function loadPosts() {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const r = await sb().from("social_posts").select("*").neq("status", "cancelled").order("created_at", { ascending: false }).order("id").range(from, from + PAGE - 1);
    if (r.error) return r;
    rows.push(...r.data);
    if (r.data.length < PAGE || rows.length >= 20 * PAGE) return { data: rows, error: null };
  }
}

export async function loadSocial() {
  if (DEMO) return demo.load();
  const [accounts, posts] = await Promise.all([
    sb().from("social_accounts").select("id, app_id, platform, handle, active, token_expires_at").order("app_id"),
    loadPosts(),
  ]);
  const rows = must(posts, "posts");
  if (rows.length) { hasTodo = "todo" in rows[0]; hasLocation = "location" in rows[0]; hasTitle = "title" in rows[0]; hasAi = "ai_generated" in rows[0]; hasReply = "first_comment_reply" in rows[0]; hasTopic = "topic" in rows[0]; hasKids = "made_for_kids" in rows[0]; }
  else {
    // empty table: ask the database which columns exist (else the first save would silently drop them)
    const has = async (c) => !(await sb().from("social_posts").select(c).limit(1)).error;
    [hasTodo, hasLocation, hasTitle, hasAi, hasReply, hasTopic, hasKids] = await Promise.all(
      ["todo", "location", "title", "ai_generated", "first_comment_reply", "topic", "made_for_kids"].map(has));
  }
  const places = hasLocation ? await sb().from("social_locations").select("id, page_id, name").order("name") : { data: [] };
  // what is already on Instagram (from the daily statistics; empty until that is set up)
  const seen = await sb().from("social_media_stats").select("media_id, account_id, caption, posted_at, permalink").order("day", { ascending: false }).limit(500);
  const published = [...new Map((seen.data ?? []).map((m) => [m.media_id, m])).values()];
  const comments = await loadComments();
  return { accounts: must(accounts, "accounts"), posts: rows, locations: places.data ?? [], published, comments };
}

// ---------- comment inbox (table from migration 20261020100000_social_comments.sql) ----------
const COMMENT_COLS = "id, account_id, remote_id, parent_remote_id, media_id, media_title, media_permalink, author, author_url, body, posted_at, like_count, own, held, status, draft, replied_at, deleted_at";
// null = not set up yet (the migration is missing) or not readable; the rest of Social keeps working.
// commentsError keeps the database's answer so the inbox can show why.
export let commentsError = null;
export async function loadComments() {
  if (DEMO) return demo.comments();
  const since = new Date(Date.now() - 120 * 864e5).toISOString(); // last 4 months are plenty for an inbox
  const r = await sb().from("social_comments").select(COMMENT_COLS).is("deleted_at", null).gte("posted_at", since).order("posted_at", { ascending: false }).limit(1000);
  commentsError = r.error ? [r.error.code, r.error.message].filter(Boolean).join(": ") : null;
  if (r.error) return null;
  return r.data;
}
export async function setCommentStatus(id, status) {
  if (DEMO) return demo.commentPatch(id, { status });
  must(await sb().from("social_comments").update({ status }).eq("id", id), "comment");
}
export async function saveDraft(id, draft) {
  if (DEMO) return demo.commentPatch(id, { draft });
  must(await sb().from("social_comments").update({ draft }).eq("id", id), "comment");
}

// social-publish ops; a German error message from the function becomes the Error's text
async function op(body) {
  const { data, error } = await sb().functions.invoke("social-publish", { body });
  if (error) {
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
export const fetchComments = async () => (DEMO ? demo.fetchComments() : (await op({ op: "comments" })).results ?? []);
export const replyComment = (id, text) => (DEMO ? demo.reply(id, text) : op({ op: "reply", comment_id: id, text }));
export const moderateComment = (id, action) => (DEMO ? demo.moderate(id, action) : op({ op: "moderate", comment_id: id, action }));
export const youtubeAuthUrl = (appId, redirectUri, state) => op({ op: "youtube-auth", app_id: appId, redirect_uri: redirectUri, state });
export const youtubeConnect = (appId, code, redirectUri) => op({ op: "youtube-connect", app_id: appId, code, redirect_uri: redirectUri });

export function subscribeComments(onChange) {
  if (DEMO) return demo.subscribe(onChange);
  const channel = sb().channel("social-comments")
    .on("postgres_changes", { event: "*", schema: "public", table: "social_comments" }, onChange)
    .subscribe();
  return () => sb().removeChannel(channel);
}

// ---------- «Heute kommentieren» and the numbers of the start page (Christoph 20.12.2026) ----------
// Nothing here posts anything: Christoph opens the reel and comments himself in the Instagram app.
// The log table comes with migration 20261220200000_reel_rules.sql; log = null until it is there.
export async function loadCommentTargets() {
  if (DEMO) return demo.commentTargets();
  const since = new Date(Date.now() - 48 * 36e5).toISOString();
  const [channels, log] = await Promise.all([
    sb().from("competitor_channels").select("*").eq("platform", "instagram").eq("active", true),
    sb().from("reel_comment_log").select("video_id, status, created_at").gte("created_at", new Date(Date.now() - 30 * 864e5).toISOString()).limit(500),
  ]);
  must(channels, "channels");
  channels.data = watchedBy(channels.data, HOME);   // Christoph comments as @leesidelab
  const ids = channels.data.map((c) => c.id);
  const videos = ids.length ? must(await sb().from("competitor_videos").select("video_id, competitor_id, title, published_at, permalink").in("competitor_id", ids).gte("published_at", since).order("published_at", { ascending: false }).limit(60), "videos") : [];
  return { channels: channels.data, videos, log: log.error ? null : log.data };
}
export async function logComment(videoId, status) {
  if (DEMO) return demo.logComment(videoId, status);
  must(await sb().from("reel_comment_log").upsert({ video_id: videoId, status }), "comment log");
}
// the Facebook token reads the Instagram numbers of other accounts (Vault, docs/social-outreach.md, step 5)
export async function metaTokenExpiry() {
  if (DEMO) return null;
  return (await sb().from("outreach_settings").select("token_expires_at").maybeSingle()).data?.token_expires_at ?? null;
}
// followers and views of @leesidelab and its reels of the last days, only the columns the start page shows
export async function loadPulse() {
  if (DEMO) return demo.pulse();
  const day = (back) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
  const acc = must(await sb().from("social_accounts").select("id").eq("app_id", "leesidelab").eq("platform", "instagram").maybeSingle(), "account");
  if (!acc) return null;
  const [account, reels] = await Promise.all([
    sb().from("social_account_stats").select("day, views:metrics->views, followers:metrics->followers_count").eq("account_id", acc.id).gte("day", day(4)).order("day"),
    sb().from("social_media_stats").select("media_id, day, kind, caption, permalink, posted_at, views:metrics->views, skip:metrics->reels_skip_rate").eq("account_id", acc.id).eq("kind", "REELS").gte("day", day(2)).gte("posted_at", new Date(Date.now() - 2.5 * 864e5).toISOString()).order("day", { ascending: false }).limit(100),
  ]);
  return { account: must(account, "account stats"), reels: must(reels, "reel stats") };
}

// story images named in a to-do ("Bild s1-beta") – uploaded by `npm run social -- import` to assets/<name>.jpg
export const assetUrl = (name) => mediaUrl(`assets/${name}.jpg`);
export const mediaUrl = (path) => (DEMO ? demo.url(path) : sb().storage.from(BUCKET).getPublicUrl(path).data.publicUrl);

const ext = (type) => (type === "image/jpeg" ? "jpg" : type === "video/quicktime" ? "mov" : "mp4");
const newPath = (postId, type, i) => `${postId}/${Date.now().toString(36)}-${i}.${ext(type)}`;

export async function uploadFile(postId, file, i) {
  const path = newPath(postId, file.type, i);
  if (DEMO) return demo.upload(path, file);
  must(await sb().storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false }), "upload");
  return path;
}

// duplicates get their own copy: files of published posts are deleted after 14 days
export async function copyFile(fromPath, postId, type, i) {
  const path = newPath(postId, type, i);
  if (DEMO) return demo.copy(fromPath, path);
  must(await sb().storage.from(BUCKET).copy(fromPath, path), "copy");
  return path;
}

const FIELDS = ["account_id", "kind", "title", "caption", "first_comment", "media", "cover_path", "scheduled_at", "source", "todo", "location", "ai_generated", "first_comment_reply", "first_comment_reply_after_hours", "quiz_answer", "quiz_correct_replies", "topic", "made_for_kids"];
// "topic" (Social → Themen) exists after migration 20261023120000_social_topic.sql; until then topics are guessed
let hasTopic = DEMO;
export const topicSupported = () => hasTopic;
// "made_for_kids" (YouTube «für Kinder») exists after migration 20261024100000_social_made_for_kids.sql
let hasKids = DEMO;
export const kidsSupported = () => hasKids;
// "first_comment_reply…" (answer below our own first comment) and "quiz_…" exist after migration 20261023100000_social_comment_reply.sql
let hasReply = DEMO;
export const replySupported = () => hasReply;
// "ai_generated" exists after migration 20261022100000_social_ai_label.sql
let hasAi = DEMO;
export const aiSupported = () => hasAi;
// "todo" exists after migration 20261014120000_social_todo.sql; until then it is left out
let hasTodo = DEMO;
// "location" + table social_locations exist after migration 20261019100000_social_location.sql
let hasLocation = DEMO;
// "title" (YouTube video title) exists after migration 20261020110000_social_youtube.sql
let hasTitle = DEMO;
export const titleSupported = () => hasTitle;
export const locationSupported = () => hasLocation;
export const todoSupported = () => hasTodo;
const pick = (post) => Object.fromEntries(FIELDS.filter((k) => k in post && (k !== "todo" || hasTodo) && (k !== "location" || hasLocation) && (k !== "title" || hasTitle) && (k !== "ai_generated" || hasAi) && ((!k.startsWith("first_comment_reply") && !k.startsWith("quiz_")) || hasReply) && (k !== "topic" || hasTopic) && (k !== "made_for_kids" || hasKids)).map((k) => [k, post[k]]));

export async function insertPost(id, post) {
  if (DEMO) return demo.insert({ id, ...pick(post) });
  return must(await sb().from("social_posts").insert({ id, ...pick(post) }).select().single(), "insert");
}

// expectedUpdatedAt: only save if nobody changed the post since it was opened (e.g. a package import) –
// otherwise an editor that was open for a while would put back files that no longer exist
export async function updatePost(id, post, expectedUpdatedAt) {
  if (DEMO) return demo.update(id, pick(post));
  let q = sb().from("social_posts").update(pick(post)).eq("id", id);
  if (expectedUpdatedAt) q = q.eq("updated_at", expectedUpdatedAt);
  const r = await q.select().maybeSingle();
  if (!r.error && !r.data && expectedUpdatedAt) {
    throw Object.assign(new Error("Dieser Beitrag wurde inzwischen geändert (z. B. durch einen Paket-Import). Bitte «Zurück» und neu öffnen – hier ist nichts gespeichert."), { code: "stale" });
  }
  return must(r, "update");
}

// a few fields of a draft (the studio's «Freigeben» brings the chosen title and title picture of a long video first)
export async function patchDraft(id, patch) {
  if (DEMO) return demo.update(id, patch);
  const r = await sb().from("social_posts").update(patch).eq("id", id).in("status", ["draft", "failed"]).select().maybeSingle();
  if (!r.error && !r.data) throw new Error("Der Beitrag ist kein Entwurf mehr – Titel und Titelbild nicht übernommen.");
  return must(r, "update");
}

export async function setStatus(id, status, scheduledAt) {
  const patch = scheduledAt === undefined ? { status } : { status, scheduled_at: scheduledAt };
  if (DEMO) return demo.update(id, patch);
  return must(await sb().from("social_posts").update(patch).eq("id", id).select().single(), "status");
}

// the to-do note may change in every status (also approved/published)
export async function setTodo(id, todo) {
  if (DEMO) return demo.update(id, { todo });
  return must(await sb().from("social_posts").update({ todo }).eq("id", id).select().single(), "todo");
}

// the topic only sorts the cockpit, so it may change in every status (like the to-do note)
export async function setTopic(id, topic) {
  const value = String(topic ?? "").trim().slice(0, 80) || null;
  if (DEMO) return demo.update(id, { topic: value });
  return must(await sb().from("social_posts").update({ topic: value }).eq("id", id).select().single(), "topic");
}

// saved places for the location picker (Facebook Page ID of a real place)
export async function addLocation(page_id, name) {
  if (DEMO) return demo.addLocation({ page_id, name });
  return must(await sb().from("social_locations").insert({ page_id, name }).select("id, page_id, name").single(), "location");
}

// Instagram statistics (daily snapshots written by social-publish, op "stats")
// every row of a query, 1'000 at a time: PostgREST returns at most 1'000 rows, and 90 days of statistics are
// more than 3'000 (6.12.2026: the table showed the state of 11.11. and missed the newest reels). The query needs a
// unique order so that no row falls between two pages.
async function allRows(query, what) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const page = must(await query().range(from, from + 999), what);
    out.push(...page);
    if (page.length < 1000) return out;
  }
}
export async function loadStats(days) {
  if (DEMO) return demo.stats(days);
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const [accountDays, mediaDays, snapshots] = await Promise.all([
    allRows(() => sb().from("social_account_stats").select("account_id, day, metrics").gte("day", since).order("day").order("account_id"), "stats"),
    allRows(() => sb().from("social_media_stats").select("media_id, account_id, day, kind, permalink, caption, posted_at, metrics").gte("day", since).order("day").order("media_id"), "stats"),
    // numbers per reel after 0, 1, 2, 3, 6, 12, 24, 48 h (10.12.2026); empty until the table exists
    allRows(() => sb().from("social_media_snapshots").select("media_id, account_id, slot_h, kind, posted_at, permalink, caption, metrics").gte("posted_at", since).order("media_id").order("slot_h"), "snapshots").catch(() => []),
  ]);
  return { accountDays, mediaDays, snapshots };
}
export async function refreshStats() {
  if (DEMO) return [];
  const { data, error } = await sb().functions.invoke("social-publish", { body: { op: "stats" } });
  if (error) throw new Error((await error.context?.json?.().catch(() => null))?.error ?? error.message);
  return data?.results ?? [];
}

export async function deletePost(id) {
  if (DEMO) return demo.remove(id);
  must(await sb().from("social_posts").delete().eq("id", id), "delete");
}

// The Edge Function publishes approved, due posts; with post_id only that one.
export async function publishNow(id) {
  if (DEMO) return demo.publish(id);
  const { data, error } = await sb().functions.invoke("social-publish", { body: { op: "publish", post_id: id } });
  if (error) {
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? error.message);
  }
  return data?.results ?? [];
}

export function subscribe(onChange) {
  if (DEMO) return demo.subscribe(onChange);
  const channel = sb().channel("social-posts")
    .on("postgres_changes", { event: "*", schema: "public", table: "social_posts" }, onChange)
    .subscribe();
  return () => sb().removeChannel(channel);
}

// ---------- «Konkurrenz»: YouTube channels of other creators (migration 20261030100000_competitors.sql) ----------
// loaded only when the tab is opened; null = not set up yet (migration missing), competitorsError keeps the answer
export let competitorsError = null;
const COMP_COLS = "*";   // few rows; works before and after 20261221100000_reel_lab_channels.sql (column channels)
const VIDEO_COLS = "video_id, competitor_id, title, published_at, duration_s, is_short, thumbnail_url";
export async function loadCompetitors() {
  if (DEMO) return demo.competitors();
  const since = new Date(Date.now() - 9 * 864e5).toISOString().slice(0, 10);   // the latest day and the one 7 days before
  const [channels, videos] = await Promise.all([
    sb().from("competitor_channels").select(COMP_COLS).order("created_at"),
    sb().from("competitor_videos").select(VIDEO_COLS).order("published_at", { ascending: false }).limit(2000),
  ]);
  const err = channels.error ?? videos.error;
  competitorsError = err ? [err.code, err.message].filter(Boolean).join(": ") : null;
  if (err) return null;
  // views per day of the last 9 days, in pages (PostgREST gives at most 1000 rows per request)
  const days = [];
  for (let from = 0; from < 20000; from += 1000) {
    const page = must(await sb().from("competitor_video_days").select("video_id, day, views").gte("day", since).order("day").range(from, from + 999), "competitor days");
    days.push(...page);
    if (page.length < 1000) break;
  }
  return { channels: channels.data, videos: videos.data, days };
}
const NEED_SQL = "Dafür muss zuerst die SQL-Datei 20261221100000_reel_lab_channels.sql in Supabase laufen.";
const oldTable = (r) => { if (r.error && /channels?\b.*(column|schema cache|does not exist)|column.*channels?\b/i.test(r.error.message)) throw new Error(NEED_SQL); return r; };
// key = our channel the account is watched for. Already on the list for another channel of ours: it gets this one too.
export async function addCompetitor(handle, note = "", platform = "youtube", key = null) {
  if (DEMO) return demo.addCompetitor(handle, note);
  const had = must(await sb().from("competitor_channels").select("*").eq("platform", platform).ilike("handle", handle.replace(/[\\%_]/g, "\\$&")).maybeSingle(), "competitor");
  if (had) {
    if (!key || watchedFor(had).includes(key)) throw new Error("duplicate");
    must(oldTable(await sb().from("competitor_channels").update({ channels: [...watchedFor(had), key] }).eq("id", had.id)), "competitor");
    return;
  }
  const row = { handle, note, platform };
  if (key && !watchedFor({ platform }).includes(key)) row.channels = [key];
  must(oldTable(await sb().from("competitor_channels").insert(row)), "competitor");
}

// ---------- «Reel-Labor» (migration 20261219100000_reel_lab.sql) ----------
// null = not set up yet; labError keeps the answer of the database
export let labError = null;
export async function loadLab() {
  if (DEMO) return demo.lab();
  const since = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);   // the latest numbers of every reel
  const [channels, lessons, rules, short, weeks] = await Promise.all([
    sb().from("competitor_channels").select(COMP_COLS).eq("platform", "instagram").order("created_at"),
    sb().from("reel_lessons").select("*").order("created_at", { ascending: false }).limit(500),
    sb().from("reel_rules").select("slug, title, updated_at").order("position"),   // long texts only when opened
    sb().from("reel_rules").select("body").eq("slug", "kurz").maybeSingle(),
    sb().from("reel_week_notes").select("*").order("week", { ascending: false }).limit(40),
  ]);
  const err = channels.error ?? lessons.error;
  labError = err ? [err.code, err.message].filter(Boolean).join(": ") : null;
  if (err) return null;
  const ids = channels.data.map((c) => c.id);
  const videos = [];   // in pages: nine channels already have over 600 posts, a request gives at most 1000
  for (let from = 0; ids.length && from < 4000; from += 1000) {
    const page = must(await sb().from("competitor_videos").select("video_id, competitor_id, title, published_at, is_short, permalink").in("competitor_id", ids).order("published_at", { ascending: false }).order("video_id").range(from, from + 999), "competitor videos");
    videos.push(...page);
    if (page.length < 1000) break;
  }
  const days = [];
  const vids = videos.map((v) => v.video_id);
  for (let i = 0; i < vids.length; i += 150) {   // only the Instagram posts, a few ids per request (URL length)
    days.push(...must(await sb().from("competitor_video_days").select("video_id, day, likes, comments").in("video_id", vids.slice(i, i + 150)).gte("day", since), "competitor days"));
  }
  // rules: null = table not there yet, the rest of the page still works
  return { channels: channels.data, videos, days, lessons: lessons.data, rules: rules.error ? null : rules.data, rulesShort: short.data?.body ?? "", weeks: weeks.error ? null : weeks.data };
}
// the posts of one of our channels, loaded when it is opened
export async function loadLabPosts(accountId) {
  if (DEMO) return demo.labPosts(accountId);
  const since = new Date(Date.now() - 4 * 864e5).toISOString().slice(0, 10);
  const rows = [];
  for (let from = 0; from < 10000; from += 1000) {
    const page = must(await sb().from("social_media_stats").select("media_id, day, kind, permalink, caption, posted_at, metrics").eq("account_id", accountId).gte("day", since).order("day").order("media_id").range(from, from + 999), "stats");
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}
export async function loadRule(slug) {
  if (DEMO) return "";
  return must(await sb().from("reel_rules").select("body").eq("slug", slug).single(), "rules").body;
}
// followers per day of one watched channel; null = table not there yet
export async function loadChannelDays(id) {
  if (DEMO) return demo.channelDays(id);
  const r = await sb().from("competitor_channel_days").select("day, followers").eq("competitor_id", id).order("day", { ascending: false }).limit(730);
  return r.error ? null : r.data.reverse();
}
export async function setLessonStatus(id, status) {
  if (DEMO) return;
  must(await sb().from("reel_lessons").update({ status, updated_at: new Date().toISOString() }).eq("id", id), "lesson");
}
export async function addLesson(lesson) {
  if (DEMO) return;
  must(await sb().from("reel_lessons").insert(lesson), "lesson");
}
// watched for several channels of ours: only this one stops, the numbers stay
export async function removeCompetitor(c, key = null) {
  const id = c.id, rest = key ? watchedFor(c).filter((k) => k !== key) : [];
  if (DEMO) return demo.removeCompetitor(id);
  if (rest.length) { must(await sb().from("competitor_channels").update({ channels: rest }).eq("id", id), "competitor"); return; }
  must(await sb().from("competitor_channels").delete().eq("id", id), "competitor");
}
export async function setCompetitorActive(id, active) {
  if (DEMO) return demo.competitorActive(id, active);
  must(await sb().from("competitor_channels").update({ active }).eq("id", id), "competitor");
}
export const runCompetitors = async () => (DEMO ? demo.runCompetitors() : op({ op: "competitors" }));

// reels after other channels (Christoph 22.12.2026): studio items whose pitch starts a line with «Konkurrenz Aufbau:» or «Konkurrenz Inhalt:»
export async function loadBorrowPlan(from) {
  if (DEMO) return [];
  return must(await sb().from("studio_items").select("id, channel, title, day, status, pitch, slug").gte("day", from).like("pitch", "%Konkurrenz %:%").order("day").limit(200), "borrowed reels");
}
