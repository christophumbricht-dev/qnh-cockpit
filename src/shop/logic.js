// Shop «damals heute» (Zeitreise Schweiz): pure helpers for the order list. Tested in tests/shop.test.mjs.
// An order comes from the website as a mail: summary, «Link: …», then the order number and one JSON line
// (see makeSpec/specText in 02_Apps/Zeitreise-Web/site/order.js). Christoph pastes the whole mail.

export const STATUS = [
  ["reserved", "Vorgemerkt"],
  ["paid", "Bezahlt"],
  ["file_ready", "Druckdatei fertig"],
  ["at_printer", "Bei Gelato"],
  ["shipped", "Versandt"],
  ["cancelled", "Storniert"],
];
export const statusLabel = (s) => STATUS.find(([id]) => id === s)?.[1] ?? s;
const FLOW = ["reserved", "paid", "file_ready", "at_printer", "shipped"];
export const nextStatus = (s) => { const i = FLOW.indexOf(s); return i >= 0 && i < FLOW.length - 1 ? FLOW[i + 1] : null; };
export const prevStatus = (s) => { const i = FLOW.indexOf(s); return i > 0 ? FLOW[i - 1] : null; };
export const isOpen = (s) => s !== "shipped" && s !== "cancelled";

const PRODUCTS = { single: "Einzelbild", pair: "Damals und heute", book: "Buch" };
const FRAMES = { none: "ohne Rahmen", natur: "Rahmen Holz natur", schwarz: "Rahmen schwarz", weiss: "Rahmen weiss" };
export const productLabel = (p) => PRODUCTS[p] ?? p;
export const formatLabel = (f) => (f ? String(f).replace("x", " × ") + " cm" : "");
export const frameLabel = (f) => (f == null ? "" : FRAMES[f] ?? `Rahmen ${f}`);

const ID = /DH-\d{8}-[A-Z0-9]{4}/;

// the JSON object that starts at `from`, with braces inside strings ignored
function objectAt(s, from) {
  let depth = 0, inStr = false, esc = false;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return s.slice(from, i + 1);
  }
  return null;
}

// Mail text → { id, spec, customer, link }. Throws an Error with a German message when it is no order.
export function parseOrderMail(text) {
  const raw = String(text ?? "");
  // quoted replies («> »), quoted-printable soft breaks («=» at the line end) and wrapped lines
  const lines = raw.replace(/\r/g, "").split("\n").map((l) => l.replace(/^(\s*>)+\s?/, ""));
  const flat = lines.join("\n").replace(/=\n/g, "").replace(/=3D/g, "=");
  const start = flat.indexOf('{"v":');
  if (start < 0) throw new Error("In diesem Text steht keine Bestellung. Die ganze Mail einfügen, mit der Zeile, die mit {\"v\": beginnt.");
  const json = objectAt(flat.replace(/\n/g, ""), flat.slice(0, start).replace(/\n/g, "").length);
  if (!json) throw new Error("Die Bestelldaten sind abgeschnitten. Die ganze Mail einfügen.");
  let spec;
  try { spec = JSON.parse(json); } catch { throw new Error("Die Bestelldaten lassen sich nicht lesen. Ist die Mail vollständig?"); }
  const problem = checkSpec(spec);
  if (problem) throw new Error(problem);
  const before = flat.slice(0, start);
  const link = before.match(/Link:\s*(https?:\/\/\S+)/)?.[1] ?? null;
  const mails = [...before.matchAll(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g)].map((m) => m[0]).filter((m) => !/^(hello|shop|info|hallo|bestellung)@/i.test(m));
  const named = before.match(/^(?:Von|From|De|Da):\s*(.+)$/im)?.[1]?.trim();
  return { id: spec.id, spec, link, customer: (named || mails[0] || "").slice(0, 300) };
}

export function checkSpec(s) {
  if (!s || typeof s !== "object" || s.v !== 1) return "Unbekanntes Format der Bestelldaten.";
  if (!ID.test(s.id ?? "") || s.id.length !== 16) return "Die Bestellnummer fehlt oder stimmt nicht (DH-JJJJMMTT-XXXX).";
  if (!PRODUCTS[s.product]) return "Unbekanntes Produkt in den Bestelldaten.";
  const b = s.bbox;
  if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite)) return "Die Koordinaten fehlen.";
  if (b[0] >= b[2] || b[1] >= b[3]) return "Die Koordinaten des Rahmens stimmen nicht.";
  if (b[0] < 5.8 || b[2] > 10.6 || b[1] < 45.7 || b[3] > 47.9) return "Der Rahmen liegt nicht in der Schweiz.";
  if (!Array.isArray(s.years) || !s.years.length || s.years.length > 30) return "Die Jahre fehlen.";
  if (!s.years.every((y) => y && typeof y.layer === "string" && y.layer)) return "Bei einem Jahr fehlt die swisstopo-Ebene.";
  return null;
}

export const centerOf = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];

// WGS84 → Swiss LV95 (swisstopo approximate formula, about 1 m)
export function toLV95(lng, lat) {
  const p = (lat * 3600 - 169028.66) / 10000, l = (lng * 3600 - 26782.5) / 10000;
  const e = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3;
  const n = 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3;
  return [Math.round(e), Math.round(n)];
}

// width and height of the frame on the ground in metres
export function sizeM(b) {
  const lat = ((b[1] + b[3]) / 2) * Math.PI / 180;
  return [Math.round((b[2] - b[0]) * 111320 * Math.cos(lat)), Math.round((b[3] - b[1]) * 110574)];
}

export function geoAdminUrl(b) {
  const [e, n] = toLV95(...centerOf(b));
  return `https://map.geo.admin.ch/#/map?lang=de&center=${e},${n}&z=11&bgLayer=ch.swisstopo.pixelkarte-farbe`;
}

// CHF of the order (the price the website showed, own text included)
export const priceOf = (o) => (Number.isFinite(o?.spec?.price) ? o.spec.price : null);

export function counts(rows) {
  const c = Object.fromEntries(STATUS.map(([id]) => [id, 0]));
  for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1;
  return { ...c, open: rows.filter((r) => isOpen(r.status)).length, all: rows.length };
}

// the order with a filter: open (default), one status, or all; newest first
export function filterOrders(rows, f = "open") {
  const list = f === "all" ? rows : f === "open" ? rows.filter((r) => isOpen(r.status)) : rows.filter((r) => r.status === f);
  return [...list].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

// the years of an order as short text: «1930, 1960, heute» (books: first – last and count)
export function yearsText(spec) {
  const y = (spec?.years ?? []).map((e) => e.label);
  if (spec?.product === "book" && y.length > 3) return `${y[0]} bis ${y[y.length - 1]} (${y.length} Seiten)`;
  return y.join(", ");
}
