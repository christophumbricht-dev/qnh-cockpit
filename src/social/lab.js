// Social → «Reel-Labor» (Christoph 19.12.2026: «alles analysieren und unsere Reels stetig verbessern, Ziel 1 Million
// Viewer pro Reel»). Pure, tested in tests/social-lab.test.mjs. Our own Instagram reels (social_media_stats), the
// watched Instagram accounts (competitor_* with platform instagram) and the lessons (reel_lessons).
import { median } from "./competitors.js";

// our channels are «app/platform», as in the Digital Studio. The goal of 1 million views is for the Leeside reels.
export const HOME = "leesidelab/instagram";
export const channelKey = (a) => `${a.app_id}/${a.platform}`;
// whom a watched account is for: its list, or (empty) the channel it was first collected for
const FIRST_FOR = { instagram: HOME, youtube: "airspaceunfolded/youtube" };
export const watchedFor = (c) => (c?.channels?.length ? c.channels : [FIRST_FOR[c?.platform ?? "youtube"]]);
export const watchedBy = (channels, key) => (channels ?? []).filter((c) => watchedFor(c).includes(key));
export const ofChannel = (rows, key) => (rows ?? []).filter((r) => (r.channel ?? HOME) === key);
// what a channel posts; the first kind that is there opens
export const POST_KINDS = { REELS: ["Reel", "Reels"], CAROUSEL: ["Karussell", "Karussells"], FEED: ["Bild", "Bilder"], VIDEO: ["langes Video", "lange Videos", "langen Videos"], SHORT: ["Short", "Shorts"] };
export function kindsOf(rows) {
  const ids = new Map();
  for (const r of rows ?? []) (ids.get(r.kind) ?? ids.set(r.kind, new Set()).get(r.kind)).add(r.media_id);
  return Object.keys(POST_KINDS).filter((k) => ids.has(k)).map((k) => ({ kind: k, count: ids.get(k).size }));
}

export const GOAL = 1_000_000;
export const STEPS = [10_000, 100_000, 300_000, 1_000_000];
export const SMALL_STEPS = [500, 1_000, 10_000, 100_000];   // channels without a goal of their own
const DAY = 864e5;
const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const per1000 = (x, views) => (x == null || !views ? null : (x / views) * 1000);

// rows of social_media_stats (several days per post) → one post each with its latest numbers. YouTube sends the watch
// time days later than the views, so a number missing on the last day comes from the day before.
export function ourReels(rows, now = new Date(), kind = "REELS") {
  const latest = new Map();
  for (const r of rows ?? []) {
    if (r.kind && r.kind !== kind) continue;
    const had = latest.get(r.media_id);
    if (!had) { latest.set(r.media_id, r); continue; }
    const [old, young] = r.day > had.day ? [had, r] : [r, had];
    latest.set(r.media_id, { ...young, metrics: { ...old.metrics, ...Object.fromEntries(Object.entries(young.metrics ?? {}).filter(([, v]) => v != null)) } });
  }
  return [...latest.values()].map((r) => {
    const m = r.metrics ?? {};
    const views = num(m.views);
    const age = Math.max(0, (new Date(now).getTime() - new Date(r.posted_at).getTime()) / DAY);
    return {
      media_id: r.media_id, permalink: r.permalink, caption: r.caption ?? "", posted_at: r.posted_at, age,
      views, shares: num(m.shares), saved: num(m.saved), likes: num(m.likes), comments: num(m.comments),
      skip: num(m.reels_skip_rate), pct: num(m.avg_view_pct),
      watch: m.ig_reels_avg_watch_time != null ? num(m.ig_reels_avg_watch_time) / 1000 : num(m.avg_view_duration),
      sharesK: per1000(num(m.shares), views), savedK: per1000(num(m.saved), views), likesK: per1000(num(m.likes), views), commentsK: per1000(num(m.comments), views),
    };
  }).filter((r) => r.views != null).sort((a, b) => b.views - a.views);
}

// how far from the goal: best reel, the usual reel (median, only reels older than 3 days) and the steps reached
export function goalSummary(reels, levels = STEPS) {
  const ripe = reels.filter((r) => r.age >= 3);
  const best = reels[0] ?? null;
  return {
    count: ripe.length,
    best,
    median: median(ripe.map((r) => r.views)),
    steps: levels.map((s) => ({ at: s, reels: reels.filter((r) => r.views >= s).length })),
    share: best ? Math.min(1, best.views / GOAL) : 0,
  };
}

// what the best quarter does differently from the weakest quarter (reels older than 3 days, at least 8 of them)
export function bestVsWeak(reels) {
  const ripe = reels.filter((r) => r.age >= 3).sort((a, b) => b.views - a.views);
  if (ripe.length < 8) return null;
  const q = Math.max(2, Math.floor(ripe.length / 4));
  const top = ripe.slice(0, q), low = ripe.slice(-q);
  const avg = (list, k) => median(list.map((r) => r[k]).filter((x) => x != null));
  const keys = [
    ["views", "Aufrufe", "mehr"], ["skip", "Wegwisch-Rate in %", "weniger"], ["watch", "Ø Wiedergabe in s", "mehr"], ["pct", "Ø angeschaut in %", "mehr"],
    ["sharesK", "Geteilt pro 1000 Aufrufe", "mehr"], ["savedK", "Gespeichert pro 1000 Aufrufe", "mehr"],
    ["likesK", "Likes pro 1000 Aufrufe", "mehr"], ["commentsK", "Kommentare pro 1000 Aufrufe", "mehr"],
  ];
  return { size: q, rows: keys.map(([k, label, better]) => ({ key: k, label, better, top: avg(top, k), low: avg(low, k) })).filter((r) => r.top != null || r.low != null) };
}

// latest likes and comments of each Instagram post of the watched accounts
export function latestLikes(days) {
  const out = new Map();
  for (const d of days ?? []) {
    if (d.likes == null) continue;
    const had = out.get(d.video_id);
    if (!had || d.day > had.day) out.set(d.video_id, d);
  }
  return out;
}

// the Instagram reels that stand out: more likes than usual on their account (median of its reels), last `withinDays`
export function igStandouts(channels, videos, days, { now = new Date(), withinDays = 60, minFactor = 2, limit = 12 } = {}) {
  const ig = new Set((channels ?? []).filter((c) => c.platform === "instagram").map((c) => c.id));
  const likes = latestLikes(days);
  const rows = (videos ?? []).filter((v) => ig.has(v.competitor_id) && v.published_at && likes.has(v.video_id)).map((v) => {
    const d = likes.get(v.video_id);
    return { ...v, likes: d.likes, comments: d.comments, age: (new Date(now).getTime() - new Date(v.published_at).getTime()) / DAY };
  });
  const usual = new Map();
  for (const r of rows) (usual.get(r.competitor_id) ?? usual.set(r.competitor_id, []).get(r.competitor_id)).push(r.likes);
  return rows.map((r) => {
    const list = usual.get(r.competitor_id);
    const m = list.length >= 5 ? median(list) : null;
    return { ...r, factor: m ? r.likes / m : null };
  }).filter((r) => r.age >= 2 && r.age <= withinDays && r.factor != null && r.factor >= minFactor)
    .sort((a, b) => b.likes - a.likes).slice(0, limit);
}

// «@name», «instagram.com/name/», «name» → «@name» (lower case, what the database allows), else null
export function parseIgHandle(input) {
  const t = String(input ?? "").trim().toLowerCase();
  const m = /instagram\.com\/([a-z0-9._]{1,30})/.exec(t) ?? /^@?([a-z0-9._]{1,30})$/.exec(t);
  return m ? `@${m[1]}` : null;
}

export const LESSON_STATUS = { neu: "Neu", im_test: "Im Test", bestaetigt: "Bestätigt", verworfen: "Verworfen" };
export const LESSON_SOURCE = { eigene: "Unsere Zahlen", konkurrenz: "Andere Kanäle", christoph: "Christoph", test: "Test" };

// «Heute kommentieren»: at most three new posts of the big accounts we watch. One per account, the biggest accounts
// first, not older than 48 h; a post that is ticked off or skipped does not come back. log = null: table missing.
export const COMMENTS_PER_DAY = 3;
const zurichDay = (d) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date(d));
export function commentTargets({ channels, videos, log } = {}, { now = new Date(), limit = COMMENTS_PER_DAY, maxHours = 48 } = {}) {
  const seen = new Set((log ?? []).map((l) => l.video_id));
  const today = zurichDay(now);
  const doneToday = (log ?? []).filter((l) => l.status === "done" && zurichDay(l.created_at) === today).length;
  const newest = new Map();
  for (const v of videos ?? []) {
    const hours = (new Date(now).getTime() - new Date(v.published_at).getTime()) / 36e5;
    if (seen.has(v.video_id) || !v.permalink || !(hours >= 0 && hours <= maxHours)) continue;
    const had = newest.get(v.competitor_id);
    if (!had || v.published_at > had.published_at) newest.set(v.competitor_id, { ...v, hours });
  }
  const list = (channels ?? []).filter((c) => newest.has(c.id))
    .sort((a, b) => (b.subscribers ?? 0) - (a.subscribers ?? 0))
    .map((c) => ({ ...newest.get(c.id), handle: c.handle, subscribers: c.subscribers }))
    .slice(0, Math.max(0, limit - doneToday));
  return { list, doneToday, done30: (log ?? []).filter((l) => l.status === "done").length };
}

// start page: the reels posted yesterday (Swiss time) with their latest numbers. The hook versions A/B/C of one reel
// share the caption: one row with the best version.
export function yesterdaysReels(rows, now = new Date()) {
  const day = zurichDay(new Date(now).getTime() - DAY);
  const latest = new Map();
  for (const r of rows ?? []) {
    if (zurichDay(r.posted_at) !== day || num(r.views) == null) continue;
    const had = latest.get(r.media_id);
    if (!had || r.day > had.day) latest.set(r.media_id, r);
  }
  const groups = new Map();
  for (const r of latest.values()) {
    const key = String(r.caption ?? "").split("\n")[0].trim() || r.media_id;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups].map(([title, list]) => {
    const best = list.reduce((a, b) => (num(b.views) > num(a.views) ? b : a));
    return { title, versions: list.length, views: num(best.views), skip: num(best.skip), permalink: best.permalink, posted_at: best.posted_at };
  }).sort((a, b) => b.views - a.views);
}

// followers now and since the first day in the rows
export function followerPulse(rows) {
  const list = (rows ?? []).filter((r) => num(r.followers) != null).sort((a, b) => a.day.localeCompare(b.day));
  if (!list.length) return null;
  const last = list.at(-1), prev = list.at(-2);
  return { followers: num(last.followers), gained: prev ? num(last.followers) - num(prev.followers) : null };
}

// ---------- one watched channel and the outliers of the week (Christoph 20.12.2026) ----------
// «Ausreisser»: at least 10 times the usual likes or comments of the channel (median of its posts). Small channels have
// a median of 2 comments, so a floor keeps chance out.
export const HIT = { factor: 10, minLikes: 500, minComments: 30 };
export function channelReels(channelId, videos, days, now = new Date()) {
  const rowsOf = new Map();
  for (const d of days ?? []) (rowsOf.get(d.video_id) ?? rowsOf.set(d.video_id, []).get(d.video_id)).push(d);
  const posts = (videos ?? []).filter((v) => v.competitor_id === channelId && v.published_at && rowsOf.has(v.video_id)).map((v) => {
    const rows = rowsOf.get(v.video_id).sort((a, b) => a.day.localeCompare(b.day));
    const last = rows.at(-1), first = rows[0];
    const span = (Date.parse(last.day) - Date.parse(first.day)) / DAY;
    return {
      ...v, likes: num(last.likes), comments: num(last.comments),
      perDay: span > 0 && num(last.likes) != null && num(first.likes) != null ? Math.round((last.likes - first.likes) / span) : null,
      age: (new Date(now).getTime() - new Date(v.published_at).getTime()) / DAY,
    };
  });
  const usual = {
    likes: median(posts.map((p) => p.likes).filter((x) => x != null)),
    comments: median(posts.map((p) => p.comments).filter((x) => x != null)),
  };
  const enough = posts.length >= 5;
  return {
    usual,
    posts: posts.map((p) => {
      const likeX = enough && usual.likes ? (p.likes ?? 0) / usual.likes : null;
      const commentX = enough && p.comments != null ? p.comments / Math.max(1, usual.comments ?? 0) : null;
      const byLikes = likeX >= HIT.factor && p.likes >= HIT.minLikes;
      const byComments = commentX >= HIT.factor && p.comments >= HIT.minComments;
      return { ...p, likeX, commentX, score: likeX ?? commentX, byLikes, byComments, hit: byLikes || byComments };
    }),
  };
}

// outliers of all watched channels posted in the last `days` days, strongest first
export function outliers(channels, videos, dayRows, { now = new Date(), days = 7 } = {}) {
  return (channels ?? []).filter((c) => c.platform === "instagram").flatMap((c) =>
    channelReels(c.id, videos, dayRows, now).posts.filter((p) => p.hit && p.age <= days).map((p) => ({ ...p, handle: c.handle })))
    .sort((a, b) => Math.max(b.likeX ?? 0, b.commentX ?? 0) - Math.max(a.likeX ?? 0, a.commentX ?? 0));
}

// our reels of the last `days` days against our usual views (median of the reels older than 3 days); the hook versions
// of one reel share the caption: the best one counts
export function ourWeek(reels, days = 7) {
  const usual = median(reels.filter((r) => r.age >= 3).map((r) => r.views));
  const best = new Map();
  for (const r of reels.filter((x) => x.age <= days)) {
    const key = r.caption.split("\n")[0].trim() || r.media_id;
    if (!best.has(key) || r.views > best.get(key).views) best.set(key, r);
  }
  return { usual, list: [...best.values()].map((r) => ({ ...r, factor: usual ? r.views / usual : null })).sort((a, b) => b.views - a.views) };
}

// ---------- reels after other channels (Christoph 22.12.2026) ----------
// Every week two reels follow another channel's hit: «Aufbau» copies the structure of a reel 3 to 4 months old
// (own pictures and words), «Inhalt» takes the topic of a reel 4 to 8 weeks old. The studio item says so in its pitch:
// «Konkurrenz Aufbau: @handle · 12.8.2026 · original title · https://www.instagram.com/reel/…/»
export const BORROW = { Aufbau: "Aufbau übernommen (Original 3 bis 4 Monate alt)", Inhalt: "Thema getestet (Original 4 bis 8 Wochen alt)" };
export function parseBorrow(pitch) {
  const m = /^Konkurrenz (Aufbau|Inhalt):\s*(.+)$/m.exec(pitch ?? "");
  if (!m) return null;
  const parts = m[2].split(" · ").map((x) => x.trim()).filter(Boolean);
  const out = { kind: m[1], handle: null, date: null, title: null, url: null };
  for (const p of parts) {
    if (!out.handle && /^@[\w.]+$/.test(p)) out.handle = p;
    else if (!out.url && /^https:\/\/\S+$/.test(p)) out.url = p;
    else if (!out.date && /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(p)) out.date = p;
    else if (!out.title) out.title = p;
  }
  return out;
}
const mondayOf = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// → [{ start, end, rows: [{ kind, item, src }] }] for this week and the next two; a missing kind is a row without item
export function borrowWeeks(items, channel = HOME, now = new Date(), weeks = 3) {
  const first = mondayOf(now);
  return Array.from({ length: weeks }, (_, i) => {
    const s = new Date(first); s.setDate(s.getDate() + 7 * i);
    const e = new Date(s); e.setDate(e.getDate() + 6);
    const [a, b] = [ymd(s), ymd(e)];
    const found = (items ?? []).filter((it) => it.status !== "dropped" && (it.channel ?? HOME) === channel && it.day >= a && it.day <= b)
      .map((it) => ({ item: it, src: parseBorrow(it.pitch) })).filter((x) => x.src)
      .sort((x, y) => x.item.day.localeCompare(y.item.day));
    const rows = Object.keys(BORROW).flatMap((k) => {
      const mine = found.filter((x) => x.src.kind === k);
      return mine.length ? mine.map((x) => ({ kind: k, ...x })) : [{ kind: k, item: null, src: null }];
    });
    return { start: a, end: b, rows };
  });
}
