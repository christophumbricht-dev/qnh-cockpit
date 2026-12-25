// Content-Panel (Christoph 25.12.2026, «ja mach 1 und 3»): Scout, Macher and Analyst plan the content together.
// Two views in the studio:
//   Fliessband: every post of the next two weeks on its way through the stations Scout → Macher → Prüfung → Studio → Post
//   Prognose gegen Wirklichkeit: the panel note of a reel against how many viewers stayed after 3 s
// Pure and tested in tests/studio-panel.test.mjs; the HTML is in ui.js.
import { addDaysIso } from "../social/weekplan.js";
import { isLate, phaseOf } from "./pipeline.js";

export const STATIONS = ["Scout", "Macher", "Prüfung", "Studio", "Post"];
// studio status → the station it is at now
const AT = { idea: 0, idea_ok: 1, draft: 1, draft_done: 2, review1: 3, work: 3, review2: 3, approved: 4 };
export const FLOW_CHANNELS = ["leesidelab/instagram", "downwind/instagram"];
export const FLOW_DAYS = 14;

// one post → its stations: ok (done), now (here now), warn (rework after Sichtung 1), bad (late), wait (still to come)
export function stationsOf(status, day, today) {
  const at = AT[status] ?? 0;
  const here = isLate(status, day, today) ? "bad" : status === "work" ? "warn" : "now";
  return STATIONS.map((_, n) => (n < at ? "ok" : n > at ? "wait" : here));
}

// → { rows: [{ item, stations, late, label }], running, late, ready, more } for the posts of the next FLOW_DAYS days.
// Rows: the ones not approved yet, late first, then by day; at most max rows, the rest counted in «more»
export function fliessband(items, today, { channels = FLOW_CHANNELS, days = FLOW_DAYS, max = 15 } = {}) {
  const end = addDaysIso(today, days - 1);
  const mine = items.filter((i) => i.day && i.day >= today && i.day <= end && channels.includes(i.channel) && i.status !== "dropped");
  const ready = mine.filter((i) => i.status === "approved").length;
  const open = mine.filter((i) => i.status !== "approved").map((item) => {
    const late = isLate(item.status, item.day, today);
    return { item, late, stations: stationsOf(item.status, item.day, today), label: phaseOf(item.status).label };
  }).sort((a, b) => Number(b.late) - Number(a.late) || a.item.day.localeCompare(b.item.day) || String(a.item.title).localeCompare(String(b.item.title)));
  return { rows: open.slice(0, max), running: open.length, late: open.filter((r) => r.late).length, ready, more: Math.max(0, open.length - max) };
}

// ---------- Prognose gegen Wirklichkeit ----------
// the panel note of a version (meta.panel from `studio panel`): the mean of its categories, or its own «mittel»
export function panelNote(meta) {
  const p = meta?.panel;
  if (!p || typeof p !== "object") return null;
  const own = Number(p.mittel);
  if (Number.isFinite(own) && own > 0) return own;
  const parts = ["thema", "hook", "ende", "teilen"].map((k) => Number(p[k])).filter((x) => Number.isFinite(x) && x > 0);
  return parts.length ? Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 10) / 10 : null;
}

// ranks with ties averaged (for Spearman)
function ranks(xs) {
  const order = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    for (let k = i; k <= j; k++) r[order[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
function pearson(xs, ys) {
  const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
export const MIN_POINTS = 6;     // fewer pairs: no correlation and no outliers yet
export const MIN_AGE_DAYS = 7;   // numbers count 7 days after airing (panel-eichung.md)

// points: [{ id, title, day, note, hold }] (hold = % still watching after 3 s)
// → { points (with outlier: "over" | "under" | null), n, rho, line: { a, b } | null }
export function prognose(points) {
  const pts = points.filter((p) => Number.isFinite(p.note) && Number.isFinite(p.hold));
  const n = pts.length;
  if (n < MIN_POINTS) return { points: pts.map((p) => ({ ...p, outlier: null })), n, rho: null, line: null };
  const xs = pts.map((p) => p.note), ys = pts.map((p) => p.hold);
  const rho = pearson(ranks(xs), ranks(ys));
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  const b = sxx ? xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / sxx : 0, a = my - b * mx;
  const res = pts.map((p) => p.hold - (a + b * p.note));
  const sd = Math.sqrt(res.reduce((s, r) => s + r * r, 0) / n);
  const cut = Math.max(8, 1.5 * sd);   // at least 8 points of hold off the line
  return { points: pts.map((p, i) => ({ ...p, outlier: res[i] > cut ? "over" : res[i] < -cut ? "under" : null })), n, rho: rho == null ? null : Math.round(rho * 100) / 100, line: { a, b } };
}

// studio items + their current version meta + numbers per Social post → the points of the chart.
// stats: Map social_post_id → { skip (reels_skip_rate %), posted_at }
export function prognosePoints(items, metaOf, stats, today, channel = "leesidelab/instagram") {
  const cutoff = addDaysIso(today, -MIN_AGE_DAYS);
  return items.filter((i) => i.channel === channel && i.social_post_id && i.day && i.day <= cutoff).flatMap((i) => {
    const note = panelNote(metaOf(i));
    const s = stats.get(i.social_post_id);
    if (note == null || s?.skip == null) return [];
    return [{ id: i.id, title: i.title, day: i.day, note, hold: Math.round((100 - Number(s.skip)) * 10) / 10 }];
  });
}
