// Leitstand, pure part (tests/leitstand.test.mjs): which chats stand where in the net, and this week against the last one.
import { median } from "../social/competitors.js";
import { addDays, zurichDay } from "../finance/calc.js";

export const STATE = {
  wait: { label: "wartet auf dich", color: "#E8743B" }, work: { label: "arbeitet", color: "#2F9E6E" }, render: { label: "rendert", color: "#2F9E6E" },
  queue: { label: "wartet auf Programm", color: "#7FB8E0" }, rest: { label: "ruht", color: "#B4C0CA" },
};
export const STALE_MIN = 20;   // the computer reports every 5 minutes
export const isStale = (iso, now = Date.now()) => !iso || now - Date.parse(iso) > STALE_MIN * 60_000;

// the first chats of a group stand in the net, the rest opens with a click on the circle. At most half of them wait for
// Christoph, else the ones at work would never show.
export function topChats(chats, group, n) {
  const all = (chats ?? []).filter((c) => c.group === group);
  const first = new Set(all.filter((c) => c.state === "wait").slice(0, Math.ceil(n / 2)));
  for (const c of [...all.filter((x) => x.state !== "wait"), ...all]) if (first.size < n) first.add(c);
  return all.filter((c) => first.has(c));
}
export const cutText = (t, n) => (String(t).length > n ? `${String(t).slice(0, n - 1).trimEnd()}…` : String(t));

// Monday of the Swiss week of a moment
export function monday(now = Date.now()) {
  const day = zurichDay(new Date(now).toISOString());
  const wd = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(day, -wd);
}

const n = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const title = (c) => String(c ?? "").split("\n")[0].trim();

// reels: rows of social_media_stats (several days per reel), snaps: views after 24 h, followers: [{ day, followers }]
export function weekCompare({ reels, snaps, followers }, now = Date.now()) {
  const start = monday(now), prev = addDays(start, -7);
  const latest = new Map();
  for (const r of reels ?? []) if (!latest.has(r.media_id) || r.day > latest.get(r.media_id).day) latest.set(r.media_id, r);
  const day1 = new Map((snaps ?? []).filter((s) => s.slot_h === 24).map((s) => [s.media_id, n(s.views)]));
  const follower = (day) => n((followers ?? []).filter((f) => f.day <= day && n(f.followers) != null).sort((a, b) => a.day.localeCompare(b.day)).at(-1)?.followers);
  const part = (from, to) => {
    const rows = [...latest.values()].filter((r) => { const d = zurichDay(r.posted_at); return d >= from && d <= to; })
      .map((r) => ({ media_id: r.media_id, title: title(r.caption) || "Ohne Text", permalink: r.permalink, posted_at: r.posted_at, views: Math.max(n(r.views) ?? 0, day1.get(r.media_id) ?? 0), keep: n(r.skip) ? 100 - n(r.skip) : null, saved: n(r.saved) ?? 0, shares: n(r.shares) ?? 0, after24: day1.get(r.media_id) ?? null }))
      .sort((a, b) => b.views - a.views);
    const views = rows.reduce((s, r) => s + r.views, 0), saved = rows.reduce((s, r) => s + r.saved, 0);
    const first = (followers ?? []).some((f) => f.day <= addDays(from, -1)) ? follower(addDays(from, -1)) : null;
    const last = follower(to);
    return { from, to, rows, views, after24: median(rows.map((r) => r.after24).filter((v) => v != null)), keep: median(rows.map((r) => r.keep).filter((v) => v != null)),
      savedK: views ? (saved / views) * 1000 : null, followers: first != null && last != null ? last - first : null };
  };
  const cur = part(start, addDays(start, 6)), old = part(prev, addDays(start, -1));
  const lines = [["views", "Aufrufe zusammen", 0], ["after24", "Üblich nach 24 Stunden", 0], ["keep", "Bleiben nach 3 Sekunden, %", 1], ["savedK", "Gespeichert pro 1'000 Aufrufe", 1], ["followers", "Neue Follower", 0]]
    .map(([key, label, digits]) => ({ key, label, digits, old: old[key], now: cur[key], up: old[key] == null || cur[key] == null || old[key] === cur[key] ? null : cur[key] > old[key] }));
  return { cur, old, lines, better: lines.filter((l) => l.up === true).length, worse: lines.filter((l) => l.up === false).length };
}

export function headline(w) {
  if (!w.cur.rows.length) return "Diese Woche ist noch kein Reel gelaufen";
  if (!w.better && !w.worse) return "Noch kein Vergleich möglich";
  if (w.better > w.worse) return `Besser als letzte Woche, in ${w.better} von ${w.better + w.worse} Werten`;
  if (w.better === w.worse) return `Gemischt: ${w.better} Werte besser, ${w.worse} schlechter`;
  return `Noch nicht besser: ${w.worse} von ${w.better + w.worse} Werten sind tiefer`;
}

export const goalSum = (goal, values = {}) => (goal?.items ?? []).reduce((s, it, i) => s + (Number(values[i] ?? it.start) || 0) * it.price, 0);

// ---------- infrastructure (Christoph 20.12.2026: «alle abhängigkeiten sehen und verstehen») ----------
// infra = { nodes: [{ id, name, island, ... }], edges: [[a, b]] }, an edge means: a needs b.
export const CHECK = { ok: { label: "in Ordnung", color: "#2F9E6E" }, warn: { label: "prüfen", color: "#D9A400" }, bad: { label: "fehlt oder kaputt", color: "#D64545" } };
export const needsOf = (infra, id) => (infra?.edges ?? []).filter(([a]) => a === id).map(([, b]) => b);
export const usedBy = (infra, id) => (infra?.edges ?? []).filter(([, b]) => b === id).map(([a]) => a);

// everything that stops, directly or through others, when this part fails; in the order of the nodes
export function fallsOut(infra, id) {
  const hit = new Set(), todo = [id];
  while (todo.length) for (const a of usedBy(infra, todo.pop())) if (a !== id && !hit.has(a)) { hit.add(a); todo.push(a); }
  return (infra?.nodes ?? []).map((n) => n.id).filter((x) => hit.has(x));
}

// places of the boxes: each island is a grid of cols columns around its centre
export const BOX = { w: 172, h: 48, dx: 184, dy: 58 };
export function islandPlaces(nodes, islands) {
  const at = new Map(), size = {};
  for (const [key, isl] of Object.entries(islands)) {
    const mine = (nodes ?? []).filter((n) => n.island === key);
    const cols = Math.min(isl.cols, Math.max(1, mine.length)), rows = Math.max(1, Math.ceil(mine.length / cols));
    mine.forEach((n, i) => {
      const r = Math.floor(i / cols), inRow = Math.min(cols, mine.length - r * cols), c = i % cols;
      at.set(n.id, [isl.x + (c - (inRow - 1) / 2) * BOX.dx, isl.y + 12 + (r - (rows - 1) / 2) * BOX.dy]);
    });
    size[key] = { rx: (cols * BOX.dx) / 2 + 44, ry: (rows * BOX.dy) / 2 + 40, n: mine.length };
  }
  return { at, size };
}
