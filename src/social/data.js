// Social posts in the QNH Core project. All rules (admins only, nothing approves itself) are enforced by
// the database (supabase/migrations/…_social.sql); this file only talks to it.
import { DEMO, client } from "../api.js";
import { QNH } from "../apps.js";
import * as demo from "./demo.js";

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
  const [comments, outreach] = await Promise.all([loadComments(), loadOutreach()]);
  return { accounts: must(accounts, "accounts"), posts: rows, locations: places.data ?? [], published, comments, outreach };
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

// ---------- «Bei anderen»: comment suggestions for other creators' posts (migration 20261021140000_social_outreach.sql) ----------
// Nothing here posts anything: Christoph copies a suggestion and comments himself in the Instagram app.
const OUT_ITEM_COLS = "id, source, username, permalink, caption, media_type, image_url, posted_at, like_count, comments_count, status, draft, alt_draft, reason, cost_usd, drafted_at, done_at";
// null = not set up yet (migration missing); outreachError keeps the database's answer
export let outreachError = null;
export async function loadOutreach() {
  if (DEMO) return demo.outreach();
  const since = new Date(Date.now() - 45 * 864e5).toISOString();
  const [settings, watch, items, months] = await Promise.all([
    sb().from("outreach_settings").select("enabled, daily_limit, monthly_budget_usd, model, rules, ig_username, token_expires_at, last_run_at, last_error").maybeSingle(),
    sb().from("outreach_watch").select("id, kind, value, active, last_checked_at, last_error").order("created_at"),
    sb().from("outreach_items").select(OUT_ITEM_COLS).in("status", ["proposed", "done", "dismissed"]).gte("drafted_at", since).order("drafted_at", { ascending: false }).limit(300),
    sb().from("outreach_cost_months").select("month, calls, suggestions, usd").order("month", { ascending: false }).limit(24),
  ]);
  const err = settings.error ?? watch.error ?? items.error ?? months.error;
  outreachError = err ? [err.code, err.message].filter(Boolean).join(": ") : null;
  if (err || !settings.data) return null;
  return { settings: settings.data, watch: watch.data, items: items.data, months: months.data };
}
export async function saveOutreachSettings(patch) {
  if (DEMO) return demo.outreachSettings(patch);
  must(await sb().from("outreach_settings").update(patch).eq("id", true), "outreach");
}
export async function addWatch(kind, value) {
  if (DEMO) return demo.addWatch(kind, value);
  must(await sb().from("outreach_watch").insert({ kind, value }), "watch");
}
export async function removeWatch(id) {
  if (DEMO) return demo.removeWatch(id);
  must(await sb().from("outreach_watch").delete().eq("id", id), "watch");
}
export async function setWatchActive(id, active) {
  if (DEMO) return demo.watchActive(id, active);
  must(await sb().from("outreach_watch").update({ active }).eq("id", id), "watch");
}
export async function setOutreachStatus(id, status, draft) {
  const patch = draft === undefined ? { status } : { status, draft };
  if (DEMO) return demo.outreachItem(id, patch);
  must(await sb().from("outreach_items").update(patch).eq("id", id), "suggestion");
}
export async function saveOutreachDraft(id, draft) {
  if (DEMO) return demo.outreachItem(id, { draft });
  must(await sb().from("outreach_items").update({ draft }).eq("id", id), "suggestion");
}
// German translation of a suggestion (cheap Claude call on the server, cost counts to the budget)
export async function translateOutreach(id, text) {
  if (DEMO) return `(Deutsch) ${text}`;
  return (await op({ op: "outreach-translate", item_id: id, text })).text ?? "";
}
export const runOutreach = async () => (DEMO ? demo.runOutreach() : op({ op: "outreach" }));
export function subscribeOutreach(onChange) {
  if (DEMO) return demo.subscribe(onChange);
  const channel = sb().channel("social-outreach")
    .on("postgres_changes", { event: "*", schema: "public", table: "outreach_items" }, onChange)
    .subscribe();
  return () => sb().removeChannel(channel);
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
const COMP_COLS = "id, platform, handle, note, active, channel_id, title, thumbnail_url, subscribers, videos, views, last_checked_at, last_error, created_at";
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
export async function addCompetitor(handle, note = "", platform = "youtube") {
  if (DEMO) return demo.addCompetitor(handle, note);
  must(await sb().from("competitor_channels").insert(platform === "youtube" ? { handle, note } : { handle, note, platform }), "competitor");
}

// ---------- «Reel-Labor» (migration 20261219100000_reel_lab.sql) ----------
// null = not set up yet; labError keeps the answer of the database
export let labError = null;
export async function loadLab() {
  if (DEMO) return { reels: [], channels: [], videos: [], days: [], lessons: [], rules: [] };
  const since = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);   // the latest numbers of every reel
  const acc = must(await sb().from("social_accounts").select("id").eq("app_id", "leesidelab").eq("platform", "instagram").maybeSingle(), "account");
  const [channels, lessons, rules, short] = await Promise.all([
    sb().from("competitor_channels").select(COMP_COLS).eq("platform", "instagram").order("created_at"),
    sb().from("reel_lessons").select("id, created_at, source, title, body, evidence, status").order("created_at", { ascending: false }).limit(200),
    sb().from("reel_rules").select("slug, title, updated_at").order("position"),   // long texts only when opened
    sb().from("reel_rules").select("body").eq("slug", "kurz").maybeSingle(),
  ]);
  const err = channels.error ?? lessons.error;
  labError = err ? [err.code, err.message].filter(Boolean).join(": ") : null;
  if (err) return null;
  const ids = channels.data.map((c) => c.id);
  const videos = ids.length ? must(await sb().from("competitor_videos").select("video_id, competitor_id, title, published_at, is_short, permalink").in("competitor_id", ids).order("published_at", { ascending: false }).limit(1000), "competitor videos") : [];
  const days = [], reels = [];
  const vids = videos.map((v) => v.video_id);
  for (let i = 0; i < vids.length; i += 150) {   // only the Instagram posts, a few ids per request (URL length)
    days.push(...must(await sb().from("competitor_video_days").select("video_id, day, likes, comments").in("video_id", vids.slice(i, i + 150)).gte("day", since), "competitor days"));
  }
  for (let from = 0; acc && from < 10000; from += 1000) {
    const page = must(await sb().from("social_media_stats").select("media_id, day, kind, permalink, caption, posted_at, metrics").eq("account_id", acc.id).gte("day", since).order("day").order("media_id").range(from, from + 999), "stats");
    reels.push(...page);
    if (page.length < 1000) break;
  }
  // rules: null = table not there yet, the rest of the page still works
  return { reels, channels: channels.data, videos, days, lessons: lessons.data, rules: rules.error ? null : rules.data, rulesShort: short.data?.body ?? "" };
}
export async function loadRule(slug) {
  if (DEMO) return "";
  return must(await sb().from("reel_rules").select("body").eq("slug", slug).single(), "rules").body;
}
export async function setLessonStatus(id, status) {
  if (DEMO) return;
  must(await sb().from("reel_lessons").update({ status, updated_at: new Date().toISOString() }).eq("id", id), "lesson");
}
export async function addLesson(lesson) {
  if (DEMO) return;
  must(await sb().from("reel_lessons").insert(lesson), "lesson");
}
export async function removeCompetitor(id) {
  if (DEMO) return demo.removeCompetitor(id);
  must(await sb().from("competitor_channels").delete().eq("id", id), "competitor");
}
export async function setCompetitorActive(id, active) {
  if (DEMO) return demo.competitorActive(id, active);
  must(await sb().from("competitor_channels").update({ active }).eq("id", id), "competitor");
}
export const runCompetitors = async () => (DEMO ? demo.runCompetitors() : op({ op: "competitors" }));
