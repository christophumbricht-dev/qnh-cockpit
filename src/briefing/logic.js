// Briefing (Christoph 21.12.2026: open it, go through the points one by one, write or dictate changes).
// The points are rows of studio_requests (kind «other») whose body is JSON starting with {"briefing": – no extra table.
// Pure: tests/briefing.test.mjs. Used by the page and by scripts/briefing.mjs.
//   body: { briefing: "2026-12-22-morgen", n: 1, text, advice, minutes, image, link, yes }   or { briefing, wish: true }
//   answer: approved = ja (with an optional note) · declined = nein · declined + «ÄNDERN: …» = do it this way instead
export const PREFIX = '{"briefing":';
export const CHANGE = "ÄNDERN: ";
const SLOTS = { morgen: "Morgenbriefing", abend: "Abendbriefing" };

export function parsePoint(row) {
  if (!String(row?.body ?? "").startsWith(PREFIX)) return null;
  let b;
  try { b = JSON.parse(row.body); } catch { return null; }
  if (!/^\d{4}-\d{2}-\d{2}-(morgen|abend)$/.test(b.briefing ?? "")) return null;
  const answer = row.answer ?? "";
  const change = row.status === "declined" && answer.startsWith(CHANGE);
  const verdict = change ? "change" : row.status === "approved" ? "yes" : row.status === "declined" ? "no" : row.status === "done" && row.decided_at ? "done" : null;
  return {
    id: row.id, title: row.title, status: row.status, decided_at: row.decided_at ?? null, briefing: b.briefing, n: Number(b.n) || 0, wish: b.wish === true,
    text: String(b.text ?? ""), advice: String(b.advice ?? ""), minutes: Number(b.minutes) || 0, image: b.image ? String(b.image) : null,
    link: /^#[\w/.-]+$/.test(b.link ?? "") ? b.link : null, yes: b.yes ? String(b.yes) : "",
    verdict, note: change ? answer.slice(CHANGE.length) : answer,
  };
}

// the newest briefing with its points in order; a retired point (done without an answer) is not shown
export function latest(rows) {
  const all = rows.map(parsePoint).filter(Boolean);
  const id = all.map((p) => p.briefing).sort((a, b) => order(a) - order(b)).at(-1);
  if (!id) return null;
  const mine = all.filter((p) => p.briefing === id);
  const points = mine.filter((p) => !p.wish && (p.status !== "done" || p.decided_at)).sort((a, b) => a.n - b.n);
  return { id, name: SLOTS[id.slice(11)], day: id.slice(0, 10), points, wishes: mine.filter((p) => p.wish) };
}
const order = (id) => Date.parse(`${id.slice(0, 10)}T${id.endsWith("abend") ? "19" : "05"}:00:00Z`);

export const openPoints = (b) => (b?.points ?? []).filter((p) => p.status === "pending");
export const minutesLeft = (b) => openPoints(b).reduce((s, p) => s + p.minutes, 0);

// the point on screen: the chosen one, else the first open one that was not put off, else the first put off
export function current(b, chosen, later = []) {
  const open = openPoints(b);
  return b?.points.find((p) => p.id === chosen) ?? open.find((p) => !later.includes(p.id)) ?? open[0] ?? null;
}

// kind: yes | no | change → the columns to write
export function answerPatch(kind, note = "") {
  const text = note.trim().slice(0, 900);
  if (kind === "change" && !text) throw new Error("Schreib oder diktiere zuerst, was anders sein soll.");
  return { status: kind === "yes" ? "approved" : "declined", answer: kind === "change" ? CHANGE + text : text || null };
}

export function pointRow(briefing, n, p) {
  const title = String(p.title ?? "").trim();
  if (!title || title.length > 200) throw new Error(`Punkt ${n}: title fehlt oder ist länger als 200 Zeichen.`);
  if (!p.advice && !p.link) throw new Error(`Punkt ${n}: advice (Empfehlung) fehlt.`);
  if (p.link && !/^#[\w/.-]+$/.test(p.link)) throw new Error(`Punkt ${n}: link muss eine Seite im Cockpit sein, zum Beispiel #studio/<slug>.`);
  const body = JSON.stringify({ briefing, n, text: p.text ?? "", advice: p.advice ?? "", minutes: Number(p.minutes) || 1, ...(p.image && { image: p.image }), ...(p.link && { link: p.link }), ...(p.yes && { yes: p.yes }) });
  if (body.length > 4000) throw new Error(`Punkt ${n}: Text zu lang.`);
  return { kind: "other", title, body };
}
export function wishRow(briefing, text) {
  const t = String(text).trim().slice(0, 1000);
  if (!t) throw new Error("Schreib oder diktiere zuerst etwas.");
  return { kind: "other", title: "Wunsch von Christoph", body: JSON.stringify({ briefing, wish: true }), status: "approved", answer: t };
}

const LABEL = { yes: "JA", no: "NEIN", change: "ÄNDERN" };
export function answerLine(p) {
  if (p.wish) return `[${p.briefing}] WUNSCH: ${p.note}  (${p.id})`;
  return `[${p.briefing}] ${p.n}. ${p.title} → ${LABEL[p.verdict]}${p.note ? `: ${p.note}` : ""}  (${p.id})`;
}
// answered and not yet worked on
export const toDo = (rows) => rows.map(parsePoint).filter((p) => p && ["yes", "no", "change"].includes(p.verdict) && ["approved", "declined"].includes(p.status));
