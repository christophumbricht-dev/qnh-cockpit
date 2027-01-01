// Status file of a project without a database of its own (docs/projekt-status.md, Christoph 1.1.2027: Dockside).
// Pure: used by scripts/project-status.mjs (check before upload) and by the project page.
export const MAX_BYTES = 100_000;
const SECRET_KEY = /^(pass(wor[dt])?|pwd|token|secret|api_?key|key|private_?key|credentials?)$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const STATES = ["live", "next", "planned", "done"];

const str = (v, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const day = (v) => (typeof v === "string" && DAY.test(v) ? v : "");
const list = (v, max = 50) => (Array.isArray(v) ? v.slice(0, max) : []);
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);

// keys that name a secret, anywhere in the file
function secretPaths(v, path = "", out = []) {
  if (Array.isArray(v)) v.forEach((x, i) => secretPaths(x, `${path}[${i}]`, out));
  else if (obj(v)) for (const [k, x] of Object.entries(v)) {
    const p = path ? `${path}.${k}` : k;
    if (SECRET_KEY.test(k)) out.push(p);
    secretPaths(x, p, out);
  }
  return out;
}

const httpsUrl = (u) => {
  try { const x = new URL(u); return x.protocol === "https:" && !x.username && !x.password ? x.href : ""; } catch { return ""; }
};

// → { ok, status (cleaned, only known fields), errors: [German texts], warnings }
export function checkStatus(raw) {
  const errors = [], warnings = [];
  let data = raw;
  if (typeof raw === "string") {
    if (raw.length > MAX_BYTES) return { ok: false, errors: [`Datei zu gross (${Math.round(raw.length / 1000)} kB, höchstens 100 kB)`], warnings };
    try { data = JSON.parse(raw); } catch (e) { return { ok: false, errors: [`Kein gültiges JSON: ${e.message}`], warnings }; }
  }
  if (!obj(data)) return { ok: false, errors: ["Die Datei muss ein JSON-Objekt sein"], warnings };
  for (const p of secretPaths(data)) errors.push(`Feld «${p}» sieht nach einem Passwort oder Schlüssel aus: weglassen`);
  if (data.version !== 1) errors.push("version muss 1 sein");
  if (!str(data.updated_at) || Number.isNaN(Date.parse(data.updated_at))) errors.push("updated_at fehlt oder ist keine Zeit");

  const releases = list(data.releases).map((r, i) => {
    const o = obj(r) ?? {};
    if (!str(o.id)) errors.push(`releases[${i}]: id fehlt`);
    if (!STATES.includes(o.state)) errors.push(`releases[${i}]: state muss ${STATES.join(", ")} sein`);
    if (o.date && !day(o.date)) warnings.push(`releases[${i}]: date nicht als YYYY-MM-DD`);
    return { id: str(o.id, 40), state: STATES.includes(o.state) ? o.state : "planned", date: day(o.date), title: str(o.title), notes: list(o.notes, 20).map((n) => str(n, 300)).filter(Boolean) };
  });
  const links = list(data.links, 20).map((l, i) => {
    const o = obj(l) ?? {};
    const url = httpsUrl(o.url);
    if (!url) errors.push(`links[${i}]: url muss mit https:// beginnen und darf keine Zugangsdaten enthalten`);
    return { label: str(o.label, 80) || url, url, note: str(o.note, 200) };
  }).filter((l) => l.url);
  const schedule = list(data.schedule).map((s, i) => {
    const o = obj(s) ?? {};
    if (!day(o.date)) errors.push(`schedule[${i}]: date fehlt (YYYY-MM-DD)`);
    return { date: day(o.date), end: day(o.end), title: str(o.title, 120) };
  }).filter((s) => s.date).sort((a, b) => a.date.localeCompare(b.date));
  const p = obj(data.panel);
  const panel = p ? {
    scale: num(p.scale) ?? 10,
    rounds: list(p.rounds, 100).map((r) => {
      const o = obj(r) ?? {};
      const scores = Object.fromEntries(Object.entries(obj(o.scores) ?? {}).filter(([, v]) => num(v) !== null).slice(0, 12).map(([k, v]) => [str(k, 40), v]));
      return { round: str(o.round, 40), date: day(o.date), scores, note: str(o.note) };
    }).filter((r) => r.round).sort((a, b) => (a.date || "").localeCompare(b.date || "")),
  } : null;
  const bugClasses = list(data.bug_classes).map((b) => {
    const o = obj(b) ?? {};
    return { name: str(o.name, 120), open: num(o.open), fixed: num(o.fixed), note: str(o.note) };
  }).filter((b) => b.name);
  const budgets = list(data.budgets, 10).map((b) => {
    const o = obj(b) ?? {};
    return { label: str(o.label, 60), used: num(o.used), limit: num(o.limit), unit: str(o.unit, 20), period: str(o.period, 40) };
  }).filter((b) => b.label && b.used !== null);
  const open = list(data.open, 100).map((t) => {
    const o = obj(t) ?? {};
    return { title: str(o.title, 200), who: o.who === "claude" ? "claude" : "christoph", due: day(o.due), note: str(o.note) };
  }).filter((t) => t.title);

  const status = { version: 1, updated_at: str(data.updated_at, 40), summary: str(data.summary, 600), releases, links, schedule, panel, bug_classes: bugClasses, budgets, open };
  return { ok: errors.length === 0, status, errors, warnings };
}

// releases shown on top: live first, then next
export const current = (releases) => [...releases.filter((r) => r.state === "live"), ...releases.filter((r) => r.state === "next")];

// the schedule with the state of each entry relative to today (YYYY-MM-DD)
export const scheduleState = (s, today) => (s.end ? (s.end < today ? "past" : s.date <= today ? "now" : "future") : s.date < today ? "past" : s.date === today ? "now" : "future");

// days until a date (YYYY-MM-DD), by calendar day
export const daysUntil = (date, today) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5);

// all score names over all rounds, in first-seen order; «Gesamt» first
export function scoreNames(rounds) {
  const seen = [];
  for (const r of rounds) for (const k of Object.keys(r.scores)) if (!seen.includes(k)) seen.push(k);
  return seen.sort((a, b) => (b === "Gesamt") - (a === "Gesamt"));
}
