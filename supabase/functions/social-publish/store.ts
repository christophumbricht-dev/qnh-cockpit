// Store implementation on Supabase (service_role client inside the Edge Function only).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { Account, Post, Store } from "./publish.ts";
import type { MediaRow, StatsStore } from "./stats.ts";
import type { CommentsStore, QuizStore, ReplyStore, StoredComment } from "./comments.ts";
import type { FollowUpStore, PreStore } from "./youtube.ts";
import type { Item, OutreachSettings, OutreachStore, Watch } from "./outreach.ts";
import type { Competitor, CompetitorStore } from "./competitors.ts";
import type { SnapshotRow, SnapshotStore } from "./snapshots.ts";
import type { HookPost, HookStore } from "./hooks.ts";

const BUCKET = "social-media";
const ACCOUNT_COLS = "id, app_id, platform, remote_id, handle, active, token_expires_at";
const COMMENT_COLS = "id, account_id, remote_id, parent_remote_id, media_id, media_title, media_permalink, author, author_url, body, posted_at, like_count, own, held, status, draft, replied_at, deleted_at, fetched_at";

function must<T>(r: { data: T; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
}

const ITEM_COLS = "id, watch_id, source, media_id, username, permalink, caption, media_type, image_url, posted_at, like_count, comments_count, status, found_at";

export function supabaseStore(db: SupabaseClient): Store & StatsStore & CommentsStore & FollowUpStore & PreStore & OutreachStore & ReplyStore & QuizStore & CompetitorStore & SnapshotStore & HookStore {
  return {
    // ---------- hook tests B/C (hooks.ts, migration 20261214100000_social_hook_variants.sql) ----------
    async hookPosts(since: Date) {
      const r = await db.from("social_posts").select("*").eq("status", "published").not("hook_variants", "is", null)
        .gte("published_at", since.toISOString()).order("published_at").limit(20);
      if (r.error && /hook_variants/.test(r.error.message)) return []; // migration not applied yet
      return must(r, "hook posts") as HookPost[];
    },
    async claimHooks(postId: string, until: Date) {
      const now = new Date().toISOString();
      const rows = must(await db.from("social_posts").update({ hook_lock_until: until.toISOString() }).eq("id", postId)
        .or(`hook_lock_until.is.null,hook_lock_until.lt.${now}`).select("id"), "claim hooks") as Array<{ id: string }>;
      return rows.length > 0;
    },
    // published hook reels of an account (media ids for the statistics)
    async hookMedia(accountId: string, since: Date) {
      const r = await db.from("social_posts").select("id, caption, hook_results, published_at").eq("account_id", accountId).eq("status", "published")
        .not("hook_results", "is", null).gte("published_at", since.toISOString()).limit(200);
      if (r.error && /hook_results/.test(r.error.message)) return [];
      const out: Array<{ media_id: string; label: string; caption: string; permalink: string | null; posted_at: string | null }> = [];
      for (const p of (must(r, "hook media") ?? []) as Array<{ caption: string; hook_results: Record<string, { media_id?: string; permalink?: string | null; published_at?: string | null }> }>) {
        for (const [label, h] of Object.entries(p.hook_results ?? {})) {
          if (h?.media_id && /^[0-9]{5,40}$/.test(h.media_id)) out.push({ media_id: h.media_id, label, caption: p.caption ?? "", permalink: h.permalink ?? null, posted_at: h.published_at ?? null });
        }
      }
      return out;
    },
    // ---------- «Konkurrenz» (competitors.ts) ----------
    async competitors() {
      return must(await db.from("competitor_channels").select("id, handle, channel_id, active, platform").order("created_at"), "competitors") as Competitor[];
    },
    async ourYoutubeAccount() {
      const rows = must(await db.from("social_accounts").select("id, app_id").eq("platform", "youtube").eq("active", true), "youtube account") as Array<{ id: string; app_id: string }>;
      return rows.find((a) => a.app_id === "leesidelab") ?? rows[0] ?? null;
    },
    async saveCompetitor(id, patch) {
      must(await db.from("competitor_channels").update(patch).eq("id", id), "competitor");
    },
    async saveCompetitorVideos(videos, days) {
      if (videos.length) must(await db.from("competitor_videos").upsert(videos, { onConflict: "video_id" }), "competitor videos");
      if (days.length) must(await db.from("competitor_video_days").upsert(days, { onConflict: "video_id,day" }), "competitor days");
    },
    async claim(postId) {
      return must(await db.rpc("social_claim", { p_post_id: postId ?? null, p_limit: 5 }), "claim") as Post[];
    },
    async account(id) {
      return must(await db.from("social_accounts").select(ACCOUNT_COLS).eq("id", id).single(), "account") as Account;
    },
    async accounts() {
      return must(await db.from("social_accounts").select(ACCOUNT_COLS), "accounts") as Account[];
    },
    async token(accountId) {
      const token = must(await db.rpc("social_token", { p_account_id: accountId }), "token") as string | null;
      if (!token) throw new Error("Für dieses Konto ist kein Token in Vault hinterlegt (docs/social-setup.md).");
      return token;
    },
    async storeToken(accountId, token, expiresAt) {
      must(await db.rpc("social_store_token", { p_account_id: accountId, p_token: token, p_expires_at: expiresAt ? expiresAt.toISOString() : null }), "store token");
    },
    async update(postId, patch) {
      must(await db.from("social_posts").update(patch).eq("id", postId), "update post");
    },
    publicUrl(path) {
      return db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    },
    async publishedWithFiles(before) {
      return must(await db.from("social_posts").select("*").eq("status", "published").is("media_deleted_at", null)
        .lt("published_at", before.toISOString()).order("published_at").limit(500), "published posts") as Post[];
    },
    async saveAccountDay(accountId: string, day: string, metrics: Record<string, number>) {
      must(await db.from("social_account_stats").upsert({ account_id: accountId, day, metrics }, { onConflict: "account_id,day" }), "account stats");
    },
    async saveMediaDays(rows: MediaRow[]) {
      if (rows.length) must(await db.from("social_media_stats").upsert(rows, { onConflict: "media_id,day" }), "media stats");
    },
    async snapshotSlots(mediaIds: string[]) {
      const rows = must(await db.from("social_media_snapshots").select("media_id, slot_h").in("media_id", mediaIds), "snapshots") as Array<{ media_id: string; slot_h: number }>;
      const out = new Map<string, Set<number>>();
      for (const r of rows) out.set(r.media_id, (out.get(r.media_id) ?? new Set()).add(r.slot_h));
      return out;
    },
    async saveSnapshots(rows: SnapshotRow[]) {
      if (rows.length) must(await db.from("social_media_snapshots").upsert(rows, { onConflict: "media_id,slot_h" }), "snapshots");
    },
    async youtubeWithoutComment(since: Date) {
      const rows = must(await db.from("social_posts").select("*, social_accounts!inner(platform)").eq("social_accounts.platform", "youtube")
        .eq("status", "published").is("remote_comment_id", null).not("remote_media_id", "is", null).neq("first_comment", "")
        .gte("published_at", since.toISOString()).limit(20), "youtube follow-up") as Array<Post & { social_accounts?: unknown }>;
      return rows.map(({ social_accounts: _a, ...p }) => p as Post).filter((p) => p.first_comment.trim()); // only spaces: nothing to write
    },
    // approved YouTube posts planned within the next day (long ones go up privately ahead of time, preuploadYoutube)
    async youtubeUpcoming(from: Date, until: Date) {
      const rows = must(await db.from("social_posts").select("*, social_accounts!inner(platform, active)").eq("social_accounts.platform", "youtube")
        .eq("social_accounts.active", true).eq("status", "approved").gt("scheduled_at", from.toISOString()).lte("scheduled_at", until.toISOString())
        .order("scheduled_at").limit(50), "youtube upcoming") as Array<Post & { social_accounts?: unknown }>;
      return rows.map(({ social_accounts: _a, ...p }) => p as Post);
    },
    async missingFiles(paths: string[]) {
      const missing: string[] = [];
      for (const p of paths) {
        const i = p.lastIndexOf("/");
        const { data, error } = await db.storage.from(BUCKET).list(p.slice(0, i), { search: p.slice(i + 1), limit: 10 });
        if (error) continue; // cannot tell – let Instagram try
        if (!(data ?? []).some((f: { name: string }) => f.name === p.slice(i + 1))) missing.push(p);
      }
      return missing;
    },
    async removeFiles(paths) {
      if (paths.length) must(await db.storage.from(BUCKET).remove(paths), "remove files");
    },

    // ---------- comments ----------
    async comments(accountId) {
      const out: StoredComment[] = [];
      for (let from = 0; ; from += 1000) { // the API returns at most 1000 rows per request
        const rows = must(await db.from("social_comments").select(COMMENT_COLS).eq("account_id", accountId).order("created_at").range(from, from + 999), "comments") as StoredComment[];
        out.push(...rows);
        if (rows.length < 1000) return out;
      }
    },
    async comment(id) {
      return must(await db.from("social_comments").select(COMMENT_COLS).eq("id", id).maybeSingle(), "comment") as StoredComment | null;
    },
    async insertComments(rows) {
      for (let i = 0; i < rows.length; i += 500) {
        must(await db.from("social_comments").upsert(rows.slice(i, i + 500), { onConflict: "account_id,remote_id", ignoreDuplicates: true }), "insert comments");
      }
    },
    async updateComments(rows) {
      // existing rows only, so the upsert is an update of exactly these columns (status and draft are not among them)
      for (let i = 0; i < rows.length; i += 500) {
        must(await db.from("social_comments").upsert(rows.slice(i, i + 500), { onConflict: "account_id,remote_id" }), "update comments");
      }
    },
    async updateComment(id, patch) {
      must(await db.from("social_comments").update(patch).eq("id", id), "update comment");
    },
    async claimReply(id, at) {
      const minuteAgo = new Date(Date.parse(at) - 60_000).toISOString();
      const rows = must(await db.from("social_comments").update({ replied_at: at }).eq("id", id)
        .or(`replied_at.is.null,replied_at.lt.${minuteAgo}`).select("id"), "claim reply") as Array<{ id: string }>;
      return rows.length === 1;
    },
    async markDeleted(ids, at) {
      for (let i = 0; i < ids.length; i += 200) must(await db.from("social_comments").update({ deleted_at: at }).in("id", ids.slice(i, i + 200)), "delete comments");
    },
    // ---------- prepared answer below our own first comment ----------
    async dueReplies(since) {
      const r = await db.from("social_posts").select("*").eq("status", "published").neq("first_comment_reply", "")
        .is("first_comment_reply_status", null).gte("published_at", since.toISOString()).order("published_at").limit(20);
      if (r.error && /does not exist|could not find/i.test(r.error.message)) return []; // migration not run yet
      return must(r, "due replies") as Post[];
    },
    async claimFirstCommentReply(postId) {
      const rows = must(await db.from("social_posts").update({ first_comment_reply_status: "sending" }).eq("id", postId)
        .eq("status", "published").is("first_comment_reply_status", null).select("id"), "claim answer") as Array<{ id: string }>;
      return rows.length === 1;
    },
    async commentByRemote(accountId, remoteId) {
      return must(await db.from("social_comments").select(COMMENT_COLS).eq("account_id", accountId).eq("remote_id", remoteId).maybeSingle(), "comment") as StoredComment | null;
    },
    // ---------- quiz: automatic answers to correct solutions ----------
    async quizPosts(since) {
      const r = await db.from("social_posts").select("*").eq("status", "published").neq("quiz_answer", "{}")
        .gte("published_at", since.toISOString()).order("published_at").limit(30);
      if (r.error && /does not exist|could not find/i.test(r.error.message)) return []; // migration not run yet
      return must(r, "quiz posts") as Post[];
    },
    async claimQuizReply(postId, author, commentId) {
      const r = await db.from("social_quiz_replies").insert({ post_id: postId, author, comment_id: commentId }).select("id").maybeSingle();
      if (r.error?.code === "23505") return null; // this person already got an answer on this post
      return (must(r, "quiz claim") as { id: string } | null)?.id ?? null;
    },
    async updateQuizReply(id, patch) {
      must(await db.from("social_quiz_replies").update(patch).eq("id", id), "quiz answer");
    },
    async upsertAccount(row) {
      return must(await db.from("social_accounts").upsert({ ...row, active: true }, { onConflict: "app_id,platform" }).select(ACCOUNT_COLS).single(), "account") as Account;
    },

    // ---------- «Bei anderen» (outreach) ----------
    async outreachSettings() {
      const r = await db.from("outreach_settings").select("enabled, daily_limit, monthly_budget_usd, model, rules, ig_user_id, ig_username, token_expires_at").maybeSingle();
      if (r.error && /does not exist|could not find/i.test(r.error.message)) return null; // migration not run yet
      return must(r, "outreach settings") as OutreachSettings | null;
    },
    async saveOutreachSettings(patch) {
      must(await db.from("outreach_settings").update(patch).eq("id", true), "outreach settings");
    },
    async watches() {
      return must(await db.from("outreach_watch").select("id, kind, value, active, hashtag_id").order("created_at"), "watch list") as Watch[];
    },
    async updateWatch(id, patch) {
      must(await db.from("outreach_watch").update(patch).eq("id", id), "watch");
    },
    async knownMedia(ids) {
      const out = new Set<string>();
      for (let i = 0; i < ids.length; i += 200) {
        const rows = must(await db.from("outreach_items").select("media_id").in("media_id", ids.slice(i, i + 200)), "known media") as Array<{ media_id: string }>;
        rows.forEach((r) => out.add(r.media_id));
      }
      return out;
    },
    async insertItems(rows) {
      if (rows.length) must(await db.from("outreach_items").upsert(rows, { onConflict: "media_id", ignoreDuplicates: true }), "insert finds");
    },
    async freshItems(since) {
      return must(await db.from("outreach_items").select(ITEM_COLS).eq("status", "new")
        .or(`posted_at.gte.${since},and(posted_at.is.null,found_at.gte.${since})`)
        .order("posted_at", { ascending: false, nullsFirst: false }).order("found_at", { ascending: false }).limit(200), "fresh finds") as Item[];
    },
    async markStale(before) {
      must(await db.from("outreach_items").update({ status: "stale" }).eq("status", "new")
        .or(`posted_at.lt.${before},and(posted_at.is.null,found_at.lt.${before})`), "stale finds");
    },
    async updateItem(id, patch) {
      // only a post that is still "new" gets a suggestion (never overwrite one that was already paid for)
      must(await db.from("outreach_items").update(patch).eq("id", id).eq("status", "new"), "suggestion");
    },
    async claimRun(now, until) {
      const rows = must(await db.from("outreach_settings").update({ run_lock_until: until.toISOString() }).eq("id", true)
        .or(`run_lock_until.is.null,run_lock_until.lt.${now.toISOString()}`).select("id"), "run lock") as Array<{ id: boolean }>;
      return rows.length === 1;
    },
    async postedExamples(limit) {
      return must(await db.from("outreach_items").select("caption, draft").eq("status", "done").neq("draft", "")
        .order("done_at", { ascending: false, nullsFirst: false }).limit(limit), "posted examples") as Array<{ caption: string; draft: string }>;
    },
    async releaseRun() {
      must(await db.from("outreach_settings").update({ run_lock_until: null }).eq("id", true), "run lock");
    },
    async spentSince(since) {
      let usd = 0, calls = 0;
      for (let from = 0; ; from += 1000) {
        const rows = must(await db.from("outreach_items").select("cost_usd").gte("drafted_at", since).order("drafted_at").range(from, from + 999), "costs") as Array<{ cost_usd: number | string }>;
        rows.forEach((r) => { usd += Number(r.cost_usd) || 0; calls++; });
        if (rows.length < 1000) return { usd, calls };
      }
    },
    async outreachToken() {
      return must(await db.rpc("outreach_token"), "outreach token") as string | null;
    },
    async storeOutreachToken(token, expiresAt) {
      must(await db.rpc("outreach_store_token", { p_token: token, p_expires_at: expiresAt ? expiresAt.toISOString() : null }), "store outreach token");
    },
  };
}
