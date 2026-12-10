// Statistik → «Aufrufe pro Reel nach dem Posten» (Christoph 10.12.2026): snapshots at 0, 1, 2, 3, 6, 12, 24, 48 h
// (social_media_snapshots, op "snapshots"). Pure: curves, comparison rows and the SVG, tested in tests/snapshots.test.mjs.
import { esc, num } from "../format.js";
import { niceMax } from "../charts.js";

export const CURVE_SLOTS = [0, 1, 2, 3, 6, 12, 24, 48];
export const COMPARE_SLOTS = [1, 3, 24, 48];
export const MAX_CURVES = 5; // fixed colour order, never cycled; older reels stay in the table

// snapshots of one account → [{ media_id, caption, posted_at, permalink, points: Map(slot → metrics) }], newest first
export function reelCurves(snaps, { kind = "REELS" } = {}) {
  const by = new Map();
  for (const s of snaps) {
    if (kind && s.kind !== kind) continue;
    let r = by.get(s.media_id);
    if (!r) by.set(s.media_id, (r = { media_id: s.media_id, caption: String(s.caption ?? "").split("\n")[0].slice(0, 60) || "(ohne Text)", posted_at: s.posted_at, permalink: s.permalink ?? null, points: new Map() }));
    r.points.set(s.slot_h, s.metrics ?? {});
  }
  return [...by.values()].sort((a, b) => String(b.posted_at).localeCompare(String(a.posted_at)));
}

// value at a slot, or null when that snapshot is missing
export const at = (curve, slot, key = "views") => {
  const v = curve.points.get(slot)?.[key];
  return typeof v === "number" ? v : null;
};

const W = 320, H = 150, PAD = { l: 34, r: 8, t: 8, b: 20 };

export function curvesSvg(curves, label) {
  const shown = curves.slice(0, MAX_CURVES).filter((c) => CURVE_SLOTS.some((s) => at(c, s) != null));
  if (!shown.length) return "";
  const max = niceMax(Math.max(0, ...shown.flatMap((c) => CURVE_SLOTS.map((s) => at(c, s) ?? 0))));
  const iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b;
  const x = (i) => PAD.l + (i / (CURVE_SLOTS.length - 1)) * iw;
  const y = (v) => PAD.t + ih - (v / max) * ih;
  const grid = [0, max / 2, max].map((v) =>
    `<line class="grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${PAD.l - 6}" y="${y(v) + 3.5}" text-anchor="end">${num(v)}</text>`).join("");
  const xLabels = CURVE_SLOTS.map((s, i) => `<text class="tick" x="${x(i)}" y="${H - 5}" text-anchor="middle">${s} h</text>`).join("");
  const lines = shown.map((c, n) => {
    const pts = CURVE_SLOTS.map((s, i) => (at(c, s) == null ? null : `${x(i).toFixed(1)},${y(at(c, s)).toFixed(1)}`)).filter(Boolean);
    const marks = CURVE_SLOTS.map((s, i) => (at(c, s) == null ? "" : `<circle class="pt" cx="${x(i).toFixed(1)}" cy="${y(at(c, s)).toFixed(1)}" r="3"/>`)).join("");
    return `<g class="series s${n + 1}">${pts.length > 1 ? `<polyline class="ln" points="${pts.join(" ")}"/>` : ""}${marks}</g>`;
  }).join("");
  const step = iw / (CURVE_SLOTS.length - 1);
  const hits = CURVE_SLOTS.map((s, i) => {
    const tip = `${s} h: ${shown.map((c, n) => `${n + 1}) ${at(c, s) == null ? "–" : num(at(c, s))}`).join(" · ")}`;
    return `<rect class="hit" x="${(x(i) - step / 2).toFixed(1)}" y="${PAD.t}" width="${step.toFixed(1)}" height="${ih}" data-tip="${esc(tip)}" data-cx="${x(i).toFixed(1)}" data-cy="${PAD.t}"/>`;
  }).join("");
  return `<svg class="chart curves" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
    ${grid}${lines}${xLabels}<line class="cross" x1="0" x2="0" y1="${PAD.t}" y2="${PAD.t + ih}" visibility="hidden"/><circle class="dot" r="0" visibility="hidden"/>${hits}</svg>`;
}

// card: chart for the newest reels, legend, and the comparison table (views after 1, 3, 24, 48 h, share still watching after 3 s)
export function curvesCard(curves, { formatDate = (iso) => iso } = {}) {
  if (!curves.length) return "";
  const shown = curves.slice(0, MAX_CURVES);
  const cell = (v, pct = false) => (v == null ? "–" : pct ? `${Math.round(v)} %` : num(Math.round(v)));
  const hold = (c) => {
    const last = [...c.points.keys()].sort((a, b) => b - a).find((s) => typeof c.points.get(s).reels_skip_rate === "number");
    return last == null ? null : 100 - c.points.get(last).reels_skip_rate;
  };
  const legend = shown.map((c, n) => `<li class="s${n + 1}"><span class="key"></span>${n + 1}) ${esc(c.caption)}</li>`).join("");
  const rows = curves.map((c) => {
    const i = shown.indexOf(c);
    return `<tr><td>${i >= 0 ? `<span class="key s${i + 1}"></span>` : ""}${c.permalink ? `<a href="${esc(c.permalink)}" target="_blank" rel="noopener">${esc(c.caption)}</a>` : esc(c.caption)}<br><span class="muted small">${esc(formatDate(c.posted_at))}</span></td>${COMPARE_SLOTS.map((s) => `<td>${cell(at(c, s))}</td>`).join("")}<td>${cell(hold(c), true)}</td></tr>`;
  }).join("");
  return `<figure class="chart-card curves-card"><figcaption><span class="chart-title">Aufrufe pro Reel nach dem Posten</span><span class="chart-num">${curves.length}</span><span class="chart-sub">Reels mit Verlauf, die neuesten ${shown.length} als Kurve</span></figcaption>
    ${curvesSvg(curves, "Aufrufe pro Reel, 0 bis 48 Stunden nach dem Posten")}
    <ol class="curves-legend">${legend}</ol>
    <div class="stats-table-wrap"><table class="stats-table curves-table"><thead><tr><th>Reel</th>${COMPARE_SLOTS.map((s) => `<th>nach ${s} h</th>`).join("")}<th>Nach 3 s</th></tr></thead><tbody>${rows}</tbody></table></div>
  </figure>`;
}
