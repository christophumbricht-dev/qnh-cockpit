// Charts of one watched channel in the Reel-Labor: followers over time and every post against the usual of the channel.
// Plain SVG like src/charts.js; `.hit` + `.cross` + `.dot` use the same hover layer in main.js.
import { esc, num } from "../format.js";

const W = 640, H = 220, PAD = { l: 80, r: 10, t: 10, b: 30 };
const IW = W - PAD.l - PAD.r, IH = H - PAD.t - PAD.b;
const dmy = (t) => new Date(t).toLocaleDateString("de-CH", { day: "numeric", month: "numeric", year: "2-digit", timeZone: "Europe/Zurich" });
const frame = (label, body) => `<svg class="chart lab-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${body}</svg>`;
const ends = (a, b) => `<text class="tick" x="${PAD.l}" y="${H - 6}">${esc(dmy(a))}</text><text class="tick" x="${W - PAD.r}" y="${H - 6}" text-anchor="end">${esc(dmy(b))}</text>`;
const row = (y, text, cls = "") => `<line class="grid ${cls}" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="tick" x="${PAD.l - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${esc(text)}</text>`;

// rows { day, followers } in order of the days; "" with fewer than two days. The axis does not start at 0: a big
// channel would be a flat line, so the numbers on the axis say where it starts.
export function followerSvg(rows, name = "") {
  const list = (rows ?? []).filter((r) => Number.isFinite(Number(r.followers)) && r.followers != null);
  if (list.length < 2) return "";
  const t = list.map((r) => Date.parse(`${r.day}T12:00:00Z`)), v = list.map((r) => Number(r.followers));
  const t0 = t[0], span = t.at(-1) - t0 || 1;
  let min = Math.min(...v), max = Math.max(...v);
  if (min === max) { min -= 1; max += 1; }
  const x = (i) => PAD.l + ((t[i] - t0) / span) * IW, y = (n) => PAD.t + IH - ((n - min) / (max - min)) * IH;
  const pts = v.map((n, i) => `${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(" ");
  const bw = IW / (v.length - 1);
  const hits = v.map((n, i) => `<rect class="hit" x="${(x(i) - bw / 2).toFixed(1)}" y="${PAD.t}" width="${bw.toFixed(1)}" height="${IH}" data-tip="${esc(`${dmy(t[i])}: ${num(n)} Follower${i ? ` (${n >= v[i - 1] ? "+" : "−"}${num(Math.abs(n - v[i - 1]))})` : ""}`)}" data-cx="${x(i).toFixed(1)}" data-cy="${y(n).toFixed(1)}"/>`).join("");
  return frame(`Follower ${name}`, `${row(y(min), num(Math.round(min)))}${row(y(max), num(Math.round(max)))}<polyline class="line" points="${pts}"/>${ends(t0, t.at(-1))}
    <line class="cross" x1="0" x2="0" y1="${PAD.t}" y2="${PAD.t + IH}" visibility="hidden"/><circle class="dot" r="4" visibility="hidden"/>${hits}`);
}

// posts from channelReels(): one dot per post, height = how many times the usual of the channel (logarithmic, so 10× and
// 100× both fit). Strong posts are filled.
export function momentumSvg(posts, name = "") {
  const list = (posts ?? []).filter((p) => p.score > 0 && p.published_at).sort((a, b) => a.published_at.localeCompare(b.published_at));
  if (list.length < 2) return "";
  const t = list.map((p) => Date.parse(p.published_at)), t0 = t[0], span = t.at(-1) - t0 || 1;
  const lo = -1, hi = Math.max(1.3, Math.log10(Math.max(...list.map((p) => p.score))) + 0.1);
  const y = (s) => PAD.t + IH - ((Math.min(hi, Math.max(lo, Math.log10(s))) - lo) / (hi - lo)) * IH;
  const marks = [0.1, 1, 10, 100, 1000].filter((s) => Math.log10(s) <= hi).map((s) => row(y(s), `${String(s).replace(".", ",")}×`, s === 10 ? "lab-ten" : "")).join("");
  const dots = list.map((p, i) => {
    const cx = (PAD.l + ((t[i] - t0) / span) * IW).toFixed(1), cy = y(p.score).toFixed(1);
    const title = String(p.title ?? "").split("\n")[0].trim().slice(0, 48);
    return `<circle class="lab-dot${p.hit ? " on" : ""}" cx="${cx}" cy="${cy}" r="${p.hit ? 5 : 3}"/>
      <circle class="hit" cx="${cx}" cy="${cy}" r="9" data-tip="${esc(`${dmy(t[i])} · ${p.score >= 10 ? Math.round(p.score) : p.score.toFixed(1).replace(".", ",")}× · ${title}`)}" data-cx="${cx}" data-cy="${cy}"/>`;
  }).join("");
  return frame(`Beiträge von ${name} im Vergleich zum Üblichen`, `${marks}${ends(t0, t.at(-1))}
    <line class="cross" x1="0" x2="0" y1="${PAD.t}" y2="${PAD.t + IH}" visibility="hidden"/><circle class="dot" r="4" visibility="hidden"/>${dots}`);
}
