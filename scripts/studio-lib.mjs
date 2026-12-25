// Pure logic of `npm run studio` (scripts/studio.mjs) and of the studio part of the Social import.
// Tested in tests/studio-cli.test.mjs.
import { createHash } from "node:crypto";
import { formatOf } from "../src/studio/logic.js";
import { afterNewVersion, phaseOf } from "../src/studio/pipeline.js";
import { validatePost, zurichToUtc } from "../src/social/validate.js";

export class CliError extends Error {}

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const SCOPE_WORDS = ["post", "channel", "all"];
const SLUG = /^[a-z0-9][a-z0-9._-]{1,80}$/;

// a package folder name → studio slug (lower case, only a-z 0-9 . _ -)
export function slugOf(name) {
  const s = String(name).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9._-]+/g, "-").replace(/^[^a-z0-9]+/, "").slice(0, 81);
  if (!SLUG.test(s)) throw new CliError(`Kein gültiger Name für das Studio: «${name}»`);
  return s;
}

// scenes.json: [{ id, label, start, end }] in seconds, ascending, inside the video
export function checkScenes(list, duration = null) {
  if (!Array.isArray(list)) throw new CliError("scenes.json muss eine Liste sein.");
  const ids = new Set();
  let last = -1;
  return list.map((s, i) => {
    const id = String(s?.id ?? "").trim();
    const label = String(s?.label ?? id).trim();
    const start = Number(s?.start), end = Number(s?.end);
    if (!id || id.length > 60) throw new CliError(`Szene ${i + 1}: «id» fehlt oder ist zu lang.`);
    if (ids.has(id)) throw new CliError(`Szene «${id}» kommt zweimal vor.`);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) throw new CliError(`Szene «${id}»: start/end stimmen nicht.`);
    if (start < last - 0.001) throw new CliError(`Szene «${id}» beginnt vor dem Ende der vorherigen.`);
    if (duration && end > duration + 0.5) throw new CliError(`Szene «${id}» endet nach dem Video (${duration.toFixed(1)} s).`);
    ids.add(id);
    last = end;
    return { id, label, start, end };
  });
}

// meta.json of a studio package (long video)
export function checkMeta(m = {}) {
  const list = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
  const titles = list(m.titles).map(String).filter(Boolean);
  if (titles.some((t) => t.length > 100)) throw new CliError("Ein Titel ist länger als 100 Zeichen (YouTube).");
  const fps = m.fps == null ? null : Number(m.fps);
  if (fps != null && !(fps >= 1 && fps <= 120)) throw new CliError("fps muss zwischen 1 und 120 liegen.");
  return {
    titles, thumbnails: list(m.thumbnails).map(String), description: String(m.description ?? ""), chapters: String(m.chapters ?? ""),
    shorts: list(m.shorts).map((s) => (typeof s === "string" ? { title: s } : s)), assumptions: list(m.assumptions).map(String),
    ...(m.first_comment ? { first_comment: String(m.first_comment) } : {}), fps,
    ...youtubeMeta(m),
  };
}

// optional in meta.json of a long YouTube video: the captions file (.srt in the folder), the language, the planned
// time (Swiss wall clock) and «for kids» – then `upload` also makes the Social draft (youtubeDraftRow)
const LANG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
function youtubeMeta(m) {
  const out = {};
  if (m.captions != null && m.captions !== "") {
    if (!/^[A-Za-z0-9._-]{1,120}\.srt$/.test(String(m.captions))) throw new CliError("«captions» ist der Name einer .srt-Datei im Ordner (nur Buchstaben, Ziffern, . _ -).");
    out.captions = String(m.captions);
  }
  if (m.lang != null && m.lang !== "") {
    if (!LANG.test(String(m.lang))) throw new CliError("«lang» ist ein Sprachcode wie «en» oder «de».");
    out.lang = String(m.lang);
  }
  if (m.publish_at != null && m.publish_at !== "") {
    if (!zurichToUtc(String(m.publish_at))) throw new CliError("«publish_at» ist Schweizer Zeit wie «2026-11-01T17:00».");
    out.publish_at = String(m.publish_at).slice(0, 16);
  }
  if (m.made_for_kids != null) {
    if (typeof m.made_for_kids !== "boolean") throw new CliError("«made_for_kids» ist true oder false.");
    out.made_for_kids = m.made_for_kids;
  }
  if (m.topic) out.topic = String(m.topic).trim().slice(0, 80);
  return out;
}

// The Social draft of a long YouTube video from the studio: the video stays in R2 (too big for the Social bucket),
// social-publish reads it from there, uploads it privately a day ahead with the chosen title picture (cover_path)
// and the captions, and switches it to public at the planned time. Title and picture are the ones Christoph chose.
//   version: { meta, source: { key, bytes }, duration }   meta.thumbnails[i].social = the picture in the Social bucket
//   video: { width, height }   captionsKey: R2 key of the .srt or null
export function youtubeDraftRow({ accountId, version, video = {}, captionsKey = null }) {
  const m = version.meta ?? {};
  const title = String((m.titles ?? [])[m.chosen_title ?? 0] ?? "").trim();
  const thumbs = m.thumbnails ?? [];
  const cover = thumbs[m.chosen_thumbnail ?? 0]?.social ?? null; // never another picture than the chosen one
  const media = [{
    path: version.source.key, type: "video/mp4", source: "r2", bytes: version.source.bytes ?? null, alt: "",
    width: video.width ?? null, height: video.height ?? null, duration: version.duration ?? null,
    ...(captionsKey ? { captions: captionsKey } : {}), ...(m.lang ? { lang: m.lang } : {}),
  }];
  const row = {
    account_id: accountId, kind: "reel", title, caption: String(m.description ?? ""), first_comment: m.made_for_kids ? "" : String(m.first_comment ?? ""),
    media, cover_path: cover, scheduled_at: m.publish_at ? zurichToUtc(m.publish_at) : null, made_for_kids: m.made_for_kids === true,
    ...(m.topic ? { topic: m.topic } : {}),
  };
  const { errors } = validatePost({ kind: "reel", items: media, caption: row.caption, first_comment: row.first_comment, platform: "youtube", title, made_for_kids: row.made_for_kids });
  if (errors.length) throw new CliError(`YouTube-Entwurf: ${errors.join(" ")}`);
  if (!row.scheduled_at) throw new CliError("YouTube-Entwurf: «publish_at» (geplante Zeit) fehlt in meta.json.");
  return row;
}

export { chosenPatch } from "../src/studio/logic.js";

// who is next: Christoph (Sichtung 1/2) or Claude (status work = open / «noch nicht» markers)
export function summary(items, markers) {
  const of = (it) => markers.filter((m) => m.item_id === it.id);
  const todo = (m) => m.status === "open" || m.status === "not_yet";
  return {
    christoph: items.filter((i) => phaseOf(i.status).who === "christoph"),
    claude: items.filter((i) => phaseOf(i.status).who === "claude" && i.status !== "dropped").map((i) => ({ item: i, open: of(i).filter(todo) })),
    approved: items.filter((i) => i.status === "approved"),
  };
}

// the markers Claude works on: the ones of the last finished review (open) and the «noch nicht» of review 2
export const workMarkers = (item, markers) => markers.filter((m) => m.item_id === item.id && (m.status === "open" || m.status === "not_yet"))
  .sort((a, b) => (a.page ?? -1) - (b.page ?? -1) || (a.at ?? -1) - (b.at ?? -1));

// resolve / reject: done in the next version (the one Claude is about to upload)
export function resolvePatch(item, note, scope = null, rule = null) {
  if (!String(note ?? "").trim()) throw new CliError("Bitte kurz sagen, was geändert wurde.");
  if (scope != null && !SCOPE_WORDS.includes(scope)) throw new CliError("--regel muss post, channel oder all sein.");
  if (scope && scope !== "post" && !String(rule ?? "").trim()) throw new CliError("Zur Regel gehört der Regeltext (wie in Abnahme-Regeln.md).");
  return { status: "done", note: String(note).trim().slice(0, 2000), scope: scope ?? null, rule: rule ? String(rule).trim().slice(0, 500) : null, done_version: item.current_version + 1 };
}
export function rejectPatch(item, why) {
  if (!String(why ?? "").trim()) throw new CliError("Bitte den Grund angeben.");
  return { status: "rejected", note: String(why).trim().slice(0, 2000), done_version: item.current_version + 1 };
}

// a new version arrives: an accepted idea becomes a draft, after the draft it is Sichtung 1, after a review (work)
// Sichtung 2; an approved item that changes needs a new approval (src/studio/pipeline.js)
export const statusAfterNewVersion = afterNewVersion;

// the version row for a Social draft (reels, carousels, Shorts): media from the Social bucket
export function versionFromPost(post, { scenes = [], fps = null, assumptions = [] } = {}) {
  const media = post.media ?? [];
  const video = media.find((m) => /^video\//.test(m.type));
  const source = video ? { kind: "storage", path: video.path, ...(video.still ? { still: video.still } : {}) }
    : { kind: "storage", pages: media.map((m) => m.path) };
  return {
    source, scenes, fps, duration: video?.duration ?? null,
    meta: {
      caption: post.caption ?? "", ...(post.title ? { titles: [post.title] } : {}), ...(post.first_comment ? { first_comment: post.first_comment } : {}),
      ...(post.quiz_correct_replies?.length ? { quiz_correct_replies: post.quiz_correct_replies } : {}), ...(assumptions.length ? { assumptions } : {}),
      // hook tests (14.12.2026): the studio shows A in full, then only the first hook_seconds of B and C
      ...(post.hook_variants?.length ? { hooks: post.hook_variants.map((h) => ({ label: h.label, path: h.path, hook_seconds: h.hook_seconds, ...(h.still ? { still: h.still } : {}) })) } : {}),
    },
  };
}
// Reels and Shorts play in the studio from Cloudflare R2, not from the Social bucket (13.11.2026: Supabase cached egress
// at 4.6 of the free 5 GB after 9 days, the studio loaded the whole 40 MB reel from Supabase each time one was opened;
// R2 has no egress fees). The Social draft keeps its bucket file for publishing (social_path), the studio version
// points to the same bytes in R2. Without R2 (studio-media missing) the version stays on the bucket.
export const reelKey = (slug, n) => `studio/${slug}/v${n}/video.mp4`;
export function reelToR2(source, key, bytes) {
  if (source?.kind !== "storage" || !source.path) return source;
  return { kind: "r2", key, bytes, social_path: source.path, ...(source.still ? { still: source.still } : {}) };
}
// the Social draft notes the R2 copy next to its bucket file (social-publish reads it from there: mirrorKey in publish.ts)
export const mediaWithR2 = (media, path, key) => (media ?? []).map((m) => (m.path === path && /^video\//.test(m.type ?? "") ? { ...m, r2: { key, of: path } } : m));
// the reels already in the studio that still play from the bucket: the current version of every item whose post
// has not gone out or been cancelled, and only while the post still uses exactly that file (`npm run studio -- r2-reels`)
export function reelMoves({ items, versions, posts }) {
  const post = new Map(posts.map((p) => [p.id, p]));
  const out = [];
  for (const it of items) {
    if (it.status === "dropped" || !it.social_post_id) continue;
    const v = versions.find((x) => x.item_id === it.id && x.version === it.current_version);
    if (v?.source?.kind !== "storage" || !v.source.path) continue;
    const p = post.get(it.social_post_id);
    if (!p || ["published", "cancelled", "publishing"].includes(p.status) || p.media_deleted_at) continue;
    if (!(p.media ?? []).some((m) => m.path === v.source.path)) continue;
    out.push({ item: it, version: v, path: v.source.path, key: reelKey(it.slug, v.version) });
  }
  return out;
}
// the package video on this PC is the file in the bucket: same size, and the same MD5 where the bucket's ETag is a
// plain MD5 (a multipart upload has «md5-n», then the size has to do)
export function sameFile({ localBytes, localMd5 }, { size, eTag }) {
  if (!Number.isFinite(Number(size)) || Number(size) !== localBytes) return false;
  const tag = String(eTag ?? "").replace(/"/g, "").toLowerCase();
  return /^[0-9a-f]{32}$/.test(tag) ? tag === localMd5 : true;
}
export const itemFromPost = (post, account, folder) => ({
  channel: `${account.app_id}/${account.platform}`,
  format: formatOf(post.kind, account.platform, (post.media ?? []).find((m) => m.duration)?.duration ?? null),
  title: (post.title || post.caption || folder).split("\n")[0].slice(0, 200), slug: slugOf(folder),
  day: post.scheduled_at ? new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date(post.scheduled_at)) : null,
  social_post_id: post.id,
});

// Christoph approved a long video in the studio before its Social draft existed: the import takes the approval over
// only if the draft is exactly what he saw (same video bytes, same description, the title he chose)
export function approvalCarriesOver(item, version, { videoHash, caption, title }) {
  if (item?.status !== "approved" || !item.approved_hash || !version) return false;
  if (item.approved_hash !== version.hash || videoHash !== version.hash) return false;
  const m = version.meta ?? {};
  const chosen = (m.titles ?? [])[m.chosen_title ?? 0] ?? "";
  return (caption ?? "").trim() === (m.description ?? "").trim() && (title ?? "").trim() === chosen.trim();
}

// markers as a review file next to the package (review-v<n>.json) and as text for the chat
export function reviewFile(item, markers) {
  return {
    item: { id: item.id, title: item.title, channel: item.channel, format: item.format, version: item.current_version, status: item.status },
    // variant: "B" | "C" = the marker sits on that hook (time within the hook clip); missing = the reel A
    markers: markers.map(({ id, version, at, page, scene_id, offset_s, x, y, target, category, body, status, variant }) => ({ id, version, at, page, scene_id, offset_s, x, y, target, category, body, status, ...(variant ? { variant } : {}) })),
  };
}
export function markerLine(m) {
  const where = m.target !== "medium" ? m.target : m.page != null ? `Seite ${m.page + 1}` : m.at != null ? `${m.at.toFixed(1)} s${m.scene_id ? ` (${m.scene_id} +${(m.offset_s ?? 0).toFixed(1)} s)` : ""}` : "ganzer Beitrag";
  return `${m.id}  ${m.variant ? `Hook ${m.variant} · ` : ""}${where}${m.x != null ? ` @${m.x}%/${m.y}%` : ""}  [${m.category}${m.status === "not_yet" ? ", noch nicht" : ""}]  ${String(m.body).replace(/\s*\n+\s*/g, " · ")}`;
}

// ---------- YouTube-Ablauf: ideas and drafts ----------
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// a new idea (step 1) → studio_items row
export function ideaRow({ channel, day, title, pitch, format = String(channel ?? "").endsWith("/youtube") ? "video_long" : "reel", slug = null }) {
  if (!/^[a-z0-9-]{2,30}\/(instagram|youtube|facebook)$/.test(channel ?? "")) throw new CliError("Kanal wie leesidelab/youtube angeben.");
  // «pool» (Christoph 25.12.2026, from 3.1.2027): an idea without a day. Christoph okays it once for the pool
  // («ideen für in den pool gebe ich auch frei»); Claude then plans it into a week himself, no second Ok («nur die reels selber»)
  const pool = day === "pool" || day === null;
  if (!pool && !DAY.test(day ?? "")) throw new CliError("Datum als YYYY-MM-DD angeben, oder «pool» für den Ideenpool.");
  if (!String(title ?? "").trim()) throw new CliError("Titel fehlt.");
  if (!String(pitch ?? "").trim()) throw new CliError("Bitte in ein, zwei Sätzen sagen, worum es geht.");
  if (!["short", "video_long", "reel", "carousel", "image", "story"].includes(format)) throw new CliError("--format short, video_long, reel, carousel, image oder story.");
  return { channel, format, title: String(title).trim().slice(0, 200), pitch: String(pitch).trim().slice(0, 2000), day: pool ? null : day, status: "idea", slug: slugOf(slug ?? (pool ? `pool-${title}` : `${day}-${title}`)) };
}
// what the chats do next with ideas: waiting on Christoph, accepted (make the draft), dropped without a replacement yet
export function ideasOverview(items) {
  const live = items.filter((i) => i.status !== "dropped");
  return {
    waiting: items.filter((i) => i.status === "idea"),   // with a day, or for the pool
    pool: poolOf(items),
    accepted: items.filter((i) => i.status === "idea_ok" && i.day),   // pool ideas get a draft only once they have a day
    replace: items.filter((i) => i.status === "dropped" && !live.some((x) => x.channel === i.channel && x.day === i.day)),
  };
}
// the idea pool: ideas Christoph okayed without a day, oldest first (they have waited longest)
export const poolOf = (items, channel = null) => items.filter((i) => i.status === "idea_ok" && !i.day && (!channel || i.channel === channel))
  .sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
// a pool idea gets its day: same check as a new idea (one reel per slot unless --zusaetzlich)
export function planCheck(item, day, items) {
  if (!item) throw new CliError("Diese Idee gibt es nicht.");
  if (item.day) throw new CliError(`«${item.title}» ist schon für ${item.day} eingeplant.`);
  if (item.status !== "idea_ok") throw new CliError(`«${item.title}» hat noch kein Ok von Christoph für den Pool.`);
  if (!DAY.test(day ?? "")) throw new CliError("Datum als YYYY-MM-DD angeben.");
  return items.filter((i) => i.id !== item.id && i.channel === item.channel && i.day === day && i.format === item.format && i.status !== "dropped");
}
// draft: scene times from the spoken lengths (a short breath between sentences; the picture keeps moving)
export function draftScenes(scenes, durations, gap = 0.4) {
  let t = 0;
  return scenes.map((s, i) => {
    const len = Math.round((durations[i] + gap) * 1000) / 1000;
    const out = { id: s.id, label: s.label ?? s.id, start: Math.round(t * 1000) / 1000, end: Math.round((t + len) * 1000) / 1000 };
    t += len;
    return out;
  });
}
// entwurf.json: { title, scenes: [{ id, label, text, image? }], meta? }
export function checkDraft(d) {
  if (!d || !Array.isArray(d.scenes) || !d.scenes.length) throw new CliError("entwurf.json braucht «scenes»: [{ id, label, text }].");
  const ids = new Set();
  return d.scenes.map((s, i) => {
    const id = String(s.id ?? `s${i + 1}`);
    if (ids.has(id)) throw new CliError(`Szene «${id}» kommt zweimal vor.`);
    ids.add(id);
    if (!String(s.text ?? "").trim()) throw new CliError(`Szene «${id}»: «text» fehlt.`);
    return { id, label: String(s.label ?? id), text: String(s.text).trim(), image: s.image ? String(s.image) : null };
  });
}
// slate text: wrap the sentence for the picture
export function wrap(text, width = 52) {
  const lines = [];
  let line = "";
  for (const w of String(text).split(/\s+/)) {
    if ((line + " " + w).trim().length > width && line) { lines.push(line); line = w; } else line = (line + " " + w).trim();
  }
  if (line) lines.push(line);
  return lines.join("\n");
}

// the import finds the idea a package belongs to: one candidate of the same channel, day and format; with several,
// the one furthest along (a draft before an accepted idea before a mere proposal), never a guess between equals
const ORDER = ["idea", "idea_ok", "draft", "draft_done", "review1", "work", "review2"];
export function pickIdea(candidates) {
  const list = (candidates ?? []).filter((i) => ORDER.includes(i.status));
  if (list.length <= 1) return list[0] ?? null;
  const rank = (i) => ORDER.indexOf(i.status);
  const top = Math.max(...list.map(rank));
  const best = list.filter((i) => rank(i) === top);
  return best.length === 1 ? best[0] : null;
}

// ---------- take over the current Social plan into the Ablauf (npm run studio -- uebernehmen) ----------
// a planned post → Ablauf status: placeholder = idea waiting for Christoph's Ok (step 1), a draft with media = the
// finished post for Sichtung 1 (step 3), approved or out = ready (green); cancelled posts are left out
export function adoptStatus(post, isPlaceholder) {
  if (post.status === "cancelled") return null;
  if (isPlaceholder(post)) return "idea";
  if (["approved", "publishing", "published"].includes(post.status)) return "approved";
  return (post.media ?? []).length ? "review1" : "idea";
}
// placeholder caption «PLATZHALTER · Föhn Teil 2: …» → the idea's title and pitch
export function placeholderText(caption) {
  const text = String(caption ?? "").replace(/^PLATZHALTER\s*[·:–-]?\s*/, "").trim();
  const [first, ...rest] = text.split("\n");
  return { title: (first || "Idee").slice(0, 200), pitch: (rest.join("\n").trim() || first || "").slice(0, 2000) };
}

// ---------- Claude in the background (scripts/studio-worker.mjs) ----------
// the daily run starts at the first check from 08:00 Swiss time, once per Swiss day
export function dailyDue(now, lastDailyAt, hour = 8) {
  const z = (d) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(d)
    .reduce((o, p) => ({ ...o, [p.type]: p.value }), {});
  const n = z(now);
  if (Number(n.hour) < hour) return false;
  if (!lastDailyAt) return true;
  const l = z(new Date(lastDailyAt));
  return `${l.year}-${l.month}-${l.day}` !== `${n.year}-${n.month}-${n.day}`;
}
// the run's report: the text after the last «ZUSAMMENFASSUNG:», else the end of the output, at most 4000 characters
export function summaryOf(output) {
  const text = String(output ?? "").replace(/\r/g, "").trim();
  const i = text.lastIndexOf("ZUSAMMENFASSUNG:");
  const s = (i >= 0 ? text.slice(i + "ZUSAMMENFASSUNG:".length) : text.slice(-1500)).trim();
  return Array.from(s).slice(0, 4000).join("") || "(kein Bericht)";
}
// a question for Christoph (voicing): checked before it goes to the cockpit
export function requestRow({ title, body = "", sentences = null, credits = null, kind = "voice", item_id = null }) {
  if (!String(title ?? "").trim()) throw new CliError("--titel fehlt.");
  const int = (v, max, name) => { if (v == null || v === true) return null; const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > max) throw new CliError(`--${name} muss eine ganze Zahl sein.`); return n; };
  if (!["voice", "other"].includes(kind)) throw new CliError("--art voice oder other.");
  const row = { kind, title: String(title).trim().slice(0, 200), body: String(body ?? "").slice(0, 4000), sentences: int(sentences, 500, "saetze"), credits: int(credits, 1000000, "credits"), item_id };
  if (kind === "voice" && (row.sentences == null || row.credits == null)) throw new CliError("Beim Vertonen gehören --saetze und --credits dazu (Regel: vor jedem ElevenLabs-Aufruf fragen).");
  return row;
}

// What may leave Cloudflare R2 (free up to 10 GB; Christoph 7.11.2026): old versions and videos already on YouTube,
// with storniert: true also cancelled ones. Never a file that a post still waiting to go out points to.
export function r2Plan({ items, versions, posts }) {
  const item = new Map(items.map((i) => [i.id, i]));
  const post = new Map(posts.map((p) => [p.id, p]));
  const inUse = new Set();
  for (const p of posts) {
    if (["cancelled", "published"].includes(p.status)) continue;
    for (const m of p.media ?? []) for (const k of [m.path, m.captions, m.r2?.key]) if (k) inUse.add(k);   // r2: the reel copy social-publish reads
  }
  const plan = [];
  for (const v of versions) {
    if (v.source?.kind !== "r2" || !v.source.key) continue;
    const i = item.get(v.item_id);
    if (!i || inUse.has(v.source.key)) continue;
    const status = post.get(i.social_post_id)?.status;
    const why = i.status === "dropped" || status === "cancelled" ? "storniert"
      : status === "published" ? "veröffentlicht"
      : v.version !== i.current_version ? "alte Fassung" : null;
    if (!why) continue;
    const small = (v.meta?.thumbnails ?? []).filter((t) => t?.key).map((t) => t.key);
    const keys = [v.source.key, ...small, ...(v.meta?.captions_key ? [v.meta.captions_key] : [])].filter((k) => !inUse.has(k));
    plan.push({ id: v.id, slug: i.slug, version: v.version, why, keys, bytes: Number(v.source.bytes) || 0 });
  }
  return plan;
}

// the version after its files left R2: the studio shows a note instead of the player, r2Usage counts nothing
export function r2Removed(v, when) {
  const thumbnails = (v.meta?.thumbnails ?? []).map((t) => (t?.key ? { ...t, bytes: 0, removed: true } : t));
  return { source: { kind: "removed", key: v.source.key, removed_at: when }, meta: { ...v.meta, thumbnails } };
}

// Content-Panel (src/studio/panel.js): the panel note of a reel, stored in meta.panel of its current version.
// Every note between 1 and 10 (comma or point), «mittel» optional (else the mean of the given notes), «runde» a short label
export function panelMeta(a = {}) {
  const num = (k) => {
    if (a[k] == null || a[k] === true) return undefined;
    const x = Number(String(a[k]).replace(",", "."));
    if (!(x >= 1 && x <= 10)) throw new CliError(`--${k} ist eine Note von 1 bis 10.`);
    return Math.round(x * 10) / 10;
  };
  const out = {};
  for (const k of ["thema", "hook", "ende", "teilen", "mittel"]) { const x = num(k); if (x !== undefined) out[k] = x; }
  const parts = ["thema", "hook", "ende", "teilen"].filter((k) => k in out);
  if (!parts.length && !("mittel" in out)) throw new CliError("Mindestens eine Note: --thema, --hook, --ende, --teilen oder --mittel.");
  if (!("mittel" in out)) out.mittel = Math.round((parts.reduce((s, k) => s + out[k], 0) / parts.length) * 10) / 10;
  if (a.runde != null && a.runde !== true) out.runde = String(a.runde).trim().slice(0, 20);
  return out;
}
