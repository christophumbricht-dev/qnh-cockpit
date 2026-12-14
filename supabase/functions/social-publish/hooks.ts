// Hook tests A/B/C (Christoph 14.12.2026). A reel may carry up to two extra versions B and C: the same reel with other
// first seconds (social_posts.hook_variants, frozen with the approval). A is published as always (publish.ts). After A
// is out, every publish run calls publishHooks: B and C go out as Instagram TRIAL reels (Content Publishing API,
// changelog 3.12.2025: REELS container with trial_params { graduation_strategy: "MANUAL" }), shown to non-followers
// only and never graduated automatically. The winner is judged later by the 3-second skip rate (cockpit statistics).
//
// Rules:
//  - a hook is only ever created with trial_params. If Instagram refuses that (account not enabled, parameter
//    unknown, …) the hook fails with the reason in hook_results; it is NEVER posted as a normal reel instead.
//  - A stays published whatever happens to B and C.
//  - the media id is saved right after media_publish, so a hook is never published twice; a container Instagram
//    reports as PUBLISHED without a known media id is not published again (failed with a note instead).
//  - per hook at most HOOK_MAX_ATTEMPTS tries for passing problems, and only within HOOK_WINDOW_H hours after A.
//  - one run at a time per post (hook_lock_until), state per hook in hook_results.

import { graph, GraphError, IG_HOST, type FetchFn } from "./graph.ts";
import { checkText, FinalError, germanError, type Account, type Post } from "./publish.ts";

export const HOOK_MAX_ATTEMPTS = 3;
export const HOOK_WINDOW_H = 20; // the bucket's videos are removed 1 day after publishing (cleanup)
export const TRIAL_PARAMS = JSON.stringify({ graduation_strategy: "MANUAL" });

export type HookVariant = {
  label: "B" | "C"; path: string; type: string; hook_seconds: number; still?: string;
  width?: number | null; height?: number | null; duration?: number | null;
};
export type HookResult = {
  status: "processing" | "published" | "failed";
  container_id?: string | null; media_id?: string | null; permalink?: string | null;
  error?: string | null; attempts?: number; published_at?: string | null;
};
export type HookPost = Omit<Post, "hook_variants" | "hook_results"> & { hook_variants?: HookVariant[] | null; hook_results?: Record<string, HookResult> | null; hook_lock_until?: string | null };

export interface HookStore {
  account(id: string): Promise<Account>;
  token(accountId: string): Promise<string>;
  publicUrl(path: string): string;
  hookPosts(since: Date): Promise<HookPost[]>; // published posts with hook_variants, published since then
  claimHooks(postId: string, until: Date): Promise<boolean>; // false: another run works on this post
  update(postId: string, patch: Record<string, unknown>): Promise<void>;
}
export type HookDeps = {
  store: HookStore; fetch: FetchFn; sleep: (ms: number) => Promise<void>; now: () => Date;
  pollMs?: number; maxPolls?: number; deadline?: number;
};
export type HookRun = { id: string; label: string; status: string; error?: string };

const done = (r?: HookResult) => !!r && (r.status === "published" || r.status === "failed");
export const hooksOpen = (p: HookPost) => (p.hook_variants ?? []).some((v) => !done(p.hook_results?.[v.label]));

// passing problems (rate limits, Meta down, network): worth another try; everything else is final for this hook
const passing = (err: unknown) =>
  !(err instanceof GraphError) ? !(err instanceof HookFinal || err instanceof FinalError) : [1, 2, 4, 17, 32, 341, 613].includes(err.code ?? 0) || err.status >= 500;
class HookFinal extends Error {}

export async function publishHooks(deps: HookDeps): Promise<HookRun[]> {
  const out: HookRun[] = [];
  // a day longer than the window: hooks still open after the window are closed with a note instead of waiting forever
  const since = new Date(deps.now().getTime() - (HOOK_WINDOW_H + 24) * 3600e3);
  for (const post of await deps.store.hookPosts(since)) {
    if (deps.deadline && deps.now().getTime() > deps.deadline) break;
    if (post.status !== "published" || !post.remote_media_id || !hooksOpen(post)) continue;
    if (!(await deps.store.claimHooks(post.id, new Date(deps.now().getTime() + 5 * 60e3)))) continue;
    const results: Record<string, HookResult> = { ...(post.hook_results ?? {}) };
    try {
      const account = await deps.store.account(post.account_id);
      if (account.platform !== "instagram") {
        for (const v of post.hook_variants ?? []) if (!done(results[v.label])) results[v.label] = { status: "failed", error: "Hook-Tests gibt es nur auf Instagram." };
      } else {
        const g = graph(deps.fetch, IG_HOST, await deps.store.token(account.id));
        for (const v of post.hook_variants ?? []) {
          if (done(results[v.label])) continue;
          if (deps.deadline && deps.now().getTime() > deps.deadline) break;
          results[v.label] = await step(deps, g, account, post, v, results[v.label] ?? { status: "processing" });
          // saved after every hook: a media id must never get lost
          await deps.store.update(post.id, { hook_results: results });
          out.push({ id: post.id, label: v.label, status: results[v.label].status, ...(results[v.label].error ? { error: results[v.label].error! } : {}) });
        }
      }
    } catch (err) {
      // e.g. no token: every open hook gets the reason, A is not touched
      for (const v of post.hook_variants ?? []) if (!done(results[v.label])) results[v.label] = { ...results[v.label], status: "failed", error: germanError(err) };
    } finally {
      await deps.store.update(post.id, { hook_results: results, hook_lock_until: null });
    }
  }
  return out;
}

async function step(deps: HookDeps, g: ReturnType<typeof graph>, account: Account, post: HookPost, v: HookVariant, prev: HookResult): Promise<HookResult> {
  let r: HookResult = { ...prev, status: "processing" };
  const fail = (error: string): HookResult => ({ ...r, status: "failed", error });
  try {
    if (r.media_id) return { ...r, status: "published", error: null };
    // too late: the video may be gone from the bucket
    if (post.published_at && deps.now().getTime() - new Date(post.published_at).getTime() > HOOK_WINDOW_H * 3600e3) {
      return fail(`Hook ${v.label} nicht veröffentlicht: nicht innerhalb von ${HOOK_WINDOW_H} Stunden nach A geschafft${r.error ? ` (zuletzt: ${r.error})` : ""}.`);
    }
    if (r.container_id) {
      const { status_code } = await g.get(r.container_id, { fields: "status_code" });
      if (status_code === "PUBLISHED") return fail(`Instagram meldet Hook ${v.label} als veröffentlicht, die Media-ID fehlt aber. Nicht nochmals veröffentlicht, bitte in der Instagram-App prüfen.`);
      if (status_code === "ERROR") throw new HookFinal(`Instagram konnte das Video von Hook ${v.label} nicht verarbeiten (MP4, H.264, AAC, 9:16 prüfen).`);
      if (status_code === "EXPIRED") r = { ...r, container_id: null };
    }
    if (!r.container_id) {
      checkText(post);
      // always as trial reel: there is no code path that creates a hook without trial_params
      const params: Record<string, string | boolean | undefined> = {
        media_type: "REELS",
        video_url: deps.store.publicUrl(v.path),
        caption: post.caption,
        cover_url: post.cover_path ? deps.store.publicUrl(post.cover_path) : undefined,
        trial_params: TRIAL_PARAMS,
        ...(post.ai_generated ? { is_ai_generated: true } : {}),
      };
      const created = await g.post(`${account.remote_id}/media`, params);
      if (!created?.id) throw new HookFinal(`Instagram hat für Hook ${v.label} keinen Container angelegt.`);
      r = { ...r, container_id: String(created.id), error: null };
      // the container id is kept even if this run ends now (the next run asks Instagram for its status)
      await deps.store.update(post.id, { hook_results: { ...(post.hook_results ?? {}), [v.label]: r } });
      post.hook_results = { ...(post.hook_results ?? {}), [v.label]: r };
    }
    const polls = deps.maxPolls ?? 5;
    for (let i = 0; i < polls; i++) {
      const { status_code } = await g.get(r.container_id!, { fields: "status_code" });
      if (status_code === "FINISHED") {
        const published = await g.post(`${account.remote_id}/media_publish`, { creation_id: r.container_id! });
        r = { ...r, media_id: String(published.id), status: "published", published_at: deps.now().toISOString(), error: null };
        await deps.store.update(post.id, { hook_results: { ...(post.hook_results ?? {}), [v.label]: r } }); // saved at once
        try { r.permalink = (await g.get(r.media_id!, { fields: "permalink" }))?.permalink ?? null; } catch { /* trial reels may have none */ }
        return r;
      }
      if (status_code === "ERROR") throw new HookFinal(`Instagram konnte das Video von Hook ${v.label} nicht verarbeiten (MP4, H.264, AAC, 9:16 prüfen).`);
      if (status_code === "PUBLISHED") return fail(`Instagram meldet Hook ${v.label} als veröffentlicht, die Media-ID fehlt aber. Nicht nochmals veröffentlicht, bitte in der Instagram-App prüfen.`);
      if (i < polls - 1) {
        if (deps.deadline && deps.now().getTime() + (deps.pollMs ?? 20000) > deps.deadline) break;
        await deps.sleep(deps.pollMs ?? 20000);
      }
    }
    return { ...r, status: "processing", error: "Instagram verarbeitet das Video noch. Der nächste Durchgang macht weiter." };
  } catch (err) {
    const attempts = (r.attempts ?? 0) + 1;
    const why = err instanceof HookFinal ? err.message
      : err instanceof GraphError ? `Instagram nimmt Hook ${v.label} als Trial Reel nicht an: ${germanError(err)}` : `Hook ${v.label}: ${germanError(err)}`;
    if (passing(err) && attempts < HOOK_MAX_ATTEMPTS) return { ...r, status: "processing", attempts, error: `${why} (Versuch ${attempts} von ${HOOK_MAX_ATTEMPTS}, nächster Versuch automatisch)` };
    return { ...r, status: "failed", attempts, error: why };
  }
}

// the Storage files of the hooks (videos, stills): for the daily cleanup next to the post's own files
export const hookFiles = (p: HookPost, withStills: boolean) =>
  (p.hook_variants ?? []).flatMap((v) => [v.path, ...(withStills && v.still ? [v.still] : [])]).filter(Boolean);
