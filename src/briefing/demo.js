// Made-up points for ?demo
const day = new Date().toISOString().slice(0, 10);
const point = (n, title, body) => ({ id: `b${n}`, title, status: "pending", answer: null, decided_at: null, body: JSON.stringify({ briefing: `${day}-morgen`, n, ...body }) });
const rows = [
  point(1, "Reel «Panel Puzzle 1» freigeben", { text: "Kommt am Sonntag um 18:00. Abnahme bestanden.", minutes: 2, link: "#studio/2026-11-08-panel-1" }),
  point(2, "Probebild Segelflugzeug: passen die Fenster?", { text: "Zwei runde Fenster auf dem Dach, drei kleine auf jeder Seite.", advice: "Ja, so rendern.", minutes: 1, image: "demo" }),
  point(3, "Titel für das Video über Bern", { text: "Vorschlag: «Der Luftraum von Bern, aufgefaltet».", advice: "Ja, der Titel sagt genau, was man sieht.", minutes: 1 }),
  point(4, "Ein Chat wartet auf dich", { text: "Er fragt, welcher Anflug zuerst kommt.", advice: "Kurz im Chat antworten.", minutes: 2, chat: "12 · Beispiel-Chat", open: "claude://claude.ai/epitaxy/local_00000000-0000-4000-8000-000000000000" }),
  point(5, "@beispielkanal · Instagram", { info: true, minutes: 1, yes: "Weiter", kanal: { handle: "beispielkanal", platform: "instagram", followers: 1240, followersDelta: 6, views: null, viewsDelta: 3400, viewsPrev: 2100, best: { title: "Beispiel-Reel über Wolken", views: 5200, delta: 1900, url: null }, notes: ["2 Beiträge in den letzten 24 Stunden veröffentlicht", "Nächster: Di., 13:00, Beispiel-Reel"] } }),
  point(6, "Deine Zeit mit Claude heute", { info: true, minutes: 1, yes: "Gelesen", advice: "Mittags eine Stunde für Beispiel-Fragen. Morgen gesammelt am Abend beantworten.", zeit: { total: 74, slots: [14, 38, 22], goal: [15, 0, 15], hours: [0, 0, 0, 0, 0, 0, 6, 8, 0, 0, 0, 12, 20, 6, 0, 0, 0, 0, 0, 14, 8, 0, 0, 0], avg: [0, 0, 0, 0, 0, 0, 9, 15, 22, 14, 17, 20, 17, 24, 25, 23, 18, 10, 6, 5, 6, 9, 11, 9], avgTotal: 250 } }),
];
let emit = () => {};
export const imageUrl = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#9fb9cc"/><path d="M60 170q120-50 280 0q-140 40-280 0z" fill="#fff"/><circle cx="150" cy="158" r="12" fill="#23313f"/><circle cx="210" cy="156" r="12" fill="#23313f"/></svg>');
export const load = async () => rows.map((r) => ({ ...r }));
export async function answer(id, patch) { Object.assign(rows.find((r) => r.id === id), patch); emit(); }
export async function addWish(row) { rows.push({ id: `w${rows.length}`, ...row }); emit(); }
export function subscribe(fn) { emit = fn; return () => {}; }
