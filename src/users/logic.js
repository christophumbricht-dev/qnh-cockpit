// Users overview of an app (Downwind, Christoph 2.1.2027). Pure helpers, tested in tests/users.test.mjs.
// Shown only once the privacy text «Nutzungsstatistik» is online (docs/auftraege/nutzer-uebersicht/datenschutz-entwurf.md).

// Switched on the day the first app update with the new privacy text comes out. Until then: only in ?demo.
export const USERS_LIVE = false;

export const COLUMNS = [
  { key: "name", label: "Name", kind: "text" },
  { key: "platform", label: "Gerät", kind: "text" },
  { key: "created_at", label: "Angemeldet", kind: "date" },
  { key: "last_active", label: "Zuletzt aktiv", kind: "date" },
  { key: "flights", label: "Flüge", kind: "num" },
  { key: "hours", label: "Stunden", kind: "num" },
  { key: "last_flight", label: "Letzter Flug", kind: "date" },
  { key: "aircraft", label: "Flugzeuge", kind: "num" },
  { key: "clubs", label: "Vereine", kind: "num" },
  { key: "wingmen", label: "Wingmen", kind: "num" },
];
export const PLATFORM = { iphone: "iPhone", android: "Android", beide: "iPhone + Android", unbekannt: "unbekannt" };

// sort by a column; empty values always last; names alphabetical (de-CH), numbers and dates biggest/newest first by default
export function sortUsers(rows, key, dir) {
  const col = COLUMNS.find((c) => c.key === key) ?? COLUMNS[3];
  const d = dir ?? (col.kind === "text" ? "asc" : "desc");
  const val = (r) => (col.key === "platform" ? PLATFORM[r.platform] ?? r.platform : r[col.key]);
  const empty = (v) => v === null || v === undefined || v === "";
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    if (empty(x) || empty(y)) return empty(x) - empty(y);
    const c = col.kind === "num" ? x - y : String(x).localeCompare(String(y), "de-CH");
    return (d === "asc" ? c : -c) || a.name.localeCompare(b.name, "de-CH");
  });
}

// next sort state after a click on a column header
export const nextSort = (cur, key) => (cur.key === key ? { key, dir: cur.dir === "asc" ? "desc" : "asc" } : { key, dir: COLUMNS.find((c) => c.key === key)?.kind === "text" ? "asc" : "desc" });

// how many were active within n days of now
export const activeWithin = (rows, days, now = Date.now()) => rows.filter((r) => r.last_active && now - Date.parse(r.last_active) <= days * 864e5).length;

// counts per device
export function platformCounts(rows) {
  const out = { iphone: 0, android: 0, beide: 0, unbekannt: 0 };
  for (const r of rows) out[r.platform in out ? r.platform : "unbekannt"]++;
  return out;
}
