// Made-up points for ?demo
const day = new Date().toISOString().slice(0, 10);
const point = (n, title, body) => ({ id: `b${n}`, title, status: "pending", answer: null, decided_at: null, body: JSON.stringify({ briefing: `${day}-morgen`, n, ...body }) });
const rows = [
  point(1, "Reel «Panel Puzzle 1» freigeben", { text: "Kommt am Sonntag um 18:00. Abnahme bestanden.", minutes: 2, link: "#studio/2026-11-08-panel-1" }),
  point(2, "Probebild Segelflugzeug: passen die Fenster?", { text: "Zwei runde Fenster auf dem Dach, drei kleine auf jeder Seite.", advice: "Ja, so rendern.", minutes: 1, image: "demo" }),
  point(3, "Titel für das Video über Bern", { text: "Vorschlag: «Der Luftraum von Bern, aufgefaltet».", advice: "Ja, der Titel sagt genau, was man sieht.", minutes: 1 }),
];
let emit = () => {};
export const imageUrl = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#9fb9cc"/><path d="M60 170q120-50 280 0q-140 40-280 0z" fill="#fff"/><circle cx="150" cy="158" r="12" fill="#23313f"/><circle cx="210" cy="156" r="12" fill="#23313f"/></svg>');
export const load = async () => rows.map((r) => ({ ...r }));
export async function answer(id, patch) { Object.assign(rows.find((r) => r.id === id), patch); emit(); }
export async function addWish(row) { rows.push({ id: `w${rows.length}`, ...row }); emit(); }
export function subscribe(fn) { emit = fn; return () => {}; }
