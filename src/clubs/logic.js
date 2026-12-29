// CluPdraft (social media for Swiss clubs, updraft.setqnh.ch): pure helpers for the club list. Tested in tests/clubs.test.mjs.
// Clubs sign up themselves since 29.12.2026 and wait with active = false until Christoph unlocks them here.

export const APP_URL = "https://updraft.setqnh.ch";

export const isWaiting = (t) => t.active === false;

// waiting clubs newest first, active ones by name
export function split(rows) {
  const list = rows ?? [];
  const waiting = list.filter(isWaiting).sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
  const active = list.filter((t) => !isWaiting(t)).sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? ""), "de"));
  return { waiting, active };
}

export const waitingCount = (rows) => (rows ?? []).filter(isWaiting).length;

// e-mails of one club from the answer of op «clubs»: unknown people come back as «?»
export const emailsOf = (emails, id) => (emails?.[id] ?? []).filter((e) => e && e !== "?");

// a text field of the profile, trimmed and cut (the club writes it, so never trust its length)
export function profileText(t, key, max = 300) {
  const v = t?.profile?.[key];
  if (v == null) return "";
  const s = String(v).trim().replace(/\s+/g, " ");
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

// Instagram: connected with a name, connected without one, or not yet
export const instagramLine = (t) => (t.ig_user_id ? (t.ig_username ? `@${t.ig_username}` : "Instagram verbunden") : "Instagram fehlt");

// the list after set-active, with that one row changed
export const withActive = (rows, id, active) => (rows ?? []).map((t) => (t.id === id ? { ...t, active } : t));

// one line on the card of the Projekte page
export function cardLine(rows) {
  if (!rows) return "";
  const { waiting, active } = split(rows);
  const parts = [`${active.length} ${active.length === 1 ? "Verein aktiv" : "Vereine aktiv"}`];
  if (waiting.length) parts.unshift(`${waiting.length} ${waiting.length === 1 ? "wartet" : "warten"} auf Freischaltung`);
  return parts.join(" · ");
}
