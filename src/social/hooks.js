// Hook tests A/B/C (14.12.2026): pure helpers for the cockpit and `npm run social -- stats --json` (tests/social-hooks.test.mjs).
// A = the reel itself (social_posts.remote_media_id), B and C = trial reels (social_posts.hook_results[label].media_id).
// The winner is the version with the lowest 3-second skip rate, but only once every version has enough views.

export const HOOK_MIN_VIEWS = 500;
export const HOOK_STATUS = { processing: "läuft", published: "veröffentlicht", failed: "Fehler" };

// the latest stats row per media id → { media_id: row }
export function latestByMedia(mediaDays) {
  const out = new Map();
  for (const m of mediaDays ?? []) {
    const had = out.get(m.media_id);
    if (!had || String(m.day) >= String(had.day)) out.set(m.media_id, m);
  }
  return out;
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// every media id that belongs to a hook B/C (kept out of the normal post list)
export const hookMediaIds = (posts) => new Set((posts ?? []).flatMap((p) => Object.values(p.hook_results ?? {}).map((h) => h?.media_id).filter(Boolean)));

// one post with hooks → { post_id, caption, rows: [{ label, media_id, status, error, views, skip_rate, avg_watch_s }], winner, verdict }
//   verdict: German sentence for the cockpit (winner, too few views, no numbers from Instagram, not yet published)
export function hookTest(post, latest) {
  const variants = post.hook_variants ?? [];
  if (!variants.length) return null;
  const metricsOf = (id) => (id ? latest.get(id)?.metrics ?? null : null);
  const row = (label, media_id, status, error) => {
    const m = metricsOf(media_id);
    const watch = num(m?.ig_reels_avg_watch_time);
    return { label, media_id: media_id ?? null, status, error: error ?? null, has_numbers: !!m && Object.keys(m).length > 0,
      views: num(m?.views), skip_rate: num(m?.reels_skip_rate), avg_watch_s: watch == null ? null : Math.round(watch / 100) / 10 };
  };
  const rows = [row("A", post.remote_media_id, post.status === "published" ? "published" : post.status, null)];
  for (const v of variants) {
    const r = post.hook_results?.[v.label];
    rows.push(row(v.label, r?.media_id, r?.status ?? (post.status === "published" ? "processing" : "waiting"), r?.error));
  }
  const live = rows.filter((r) => r.media_id);
  let winner = null, verdict;
  if (post.status !== "published") verdict = "noch nicht veröffentlicht";
  else if (rows.some((r) => r.status === "failed")) {
    const ok = live.filter((r) => r.label !== "A");
    // no winner: a version without views cannot be compared
    verdict = ok.length ? `Nicht alle Hooks sind online (${rows.filter((r) => r.status === "failed").map((r) => r.label).join(", ")} mit Fehler), darum kein Gewinner.` : "Die Hooks B/C sind nicht online, siehe Fehler.";
  } else if (live.length < rows.length) verdict = "Hooks werden noch veröffentlicht.";
  else if (live.filter((r) => r.label !== "A").every((r) => !r.has_numbers)) verdict = "Instagram liefert für die Trial Reels (noch) keine Zahlen.";
  else if (live.some((r) => (r.views ?? 0) < HOOK_MIN_VIEWS || r.skip_rate == null)) verdict = `noch zu wenig Aufrufe (jede Version braucht ${HOOK_MIN_VIEWS})`;
  else winner = best(live);
  if (winner) verdict = `Gewinner: Hook ${winner} (wenigste Wischer in den ersten 3 Sekunden)`;
  return { post_id: post.id, caption: String(post.caption ?? "").split("\n")[0].slice(0, 80), published_at: post.published_at ?? null, rows, winner, verdict };
}
const best = (rows) => [...rows].sort((a, b) => a.skip_rate - b.skip_rate || (b.views ?? 0) - (a.views ?? 0))[0].label;

// all hook tests of a list of posts (newest first)
export const hookTests = (posts, mediaDays) => {
  const latest = latestByMedia(mediaDays);
  return (posts ?? []).filter((p) => p.hook_variants?.length).map((p) => hookTest(p, latest)).filter(Boolean)
    .sort((a, b) => String(b.published_at ?? "").localeCompare(String(a.published_at ?? "")));
};
