// «?demo»: an invented snapshot, nothing of it is real
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
const day = (back) => new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
const chat = (no, title, group, state, min, text) => ({ id: `local_demo-${no}`, no: no || null, title, group, state, at: ago(min), text, web: null });
export async function snapshot() {
  return { updated_at: ago(3), data: {
    chats: [
      { ...chat(0, "Chief of Staff", "firma", "work", 1, "Verteilt die Arbeit."), chief: true },
      chat(1, "Beispiel-Reel A", "leeside", "render", 4, "Die Hälfte der Bilder ist fertig."), chat(2, "Beispiel-Reel B", "leeside", "work", 2, ""),
      chat(3, "Beispiel-Reel mit einem langen Titel", "leeside", "queue", 40, "Wartet auf die Grafikkarte."), chat(4, "Beispiel-Reel C", "leeside", "rest", 300, "Fertig im Studio."),
      chat(5, "Beispiel-Reel D", "leeside", "rest", 900, "Fertig im Studio."), chat(6, "Beispiel-Reel E", "leeside", "rest", 1900, "Fertig im Studio."),
      chat(7, "Beispiel-App", "apps", "wait", 30, "Darf die neue Fassung hochgeladen werden?"), chat(8, "Zweite App", "apps", "rest", 600, "Nichts offen."),
      chat(9, "Briefing", "firma", "rest", 500, "Heute verschickt."),
    ],
    memory: [{ title: "Kurze Antworten", text: "Beispiel für eine Notiz zur Zusammenarbeit", kind: "arbeit" }, { title: "Hook zuerst", text: "Beispiel für eine Regel", kind: "arbeit" }, { title: "Beispiel-Projekt", text: "Worum es geht", kind: "projekt" }, { title: "Beispiel", text: "Etwas über dich", kind: "dich" }],
    skills: ["Rendern", "Zeichnen", "Produktion", "Prüfung"].map((name, i) => ({ name, text: "Beispiel für einen Skill.", uses: [6, 2, 1, 0][i] })),
    helpers: ["Recherche", "Skript", "Faktencheck", "Vorab-Prüfung", "Abnahme", "Panel Skript", "Panel Schluss", "Flugzeug-Panel"].map((name) => ({ name, text: "Beispiel für einen Helfer." })),
    routines: [{ name: "Deine Sichtung", when: "Freitag", text: "Beispiel", state: "du" }, { name: "Briefing", when: "05:30", text: "Beispiel", state: "läuft", last: ago(600) }, { name: "Nachtlauf", when: "ab 08:00", text: "Beispiel. Der letzte Lauf ist gescheitert.", state: "kaputt", last: ago(500) }],
    gpu: { owner: "beispiel-a", since: ago(130), waiting: ["beispiel-b"] },
    infra: {
      nodes: [["du", "Du · E-Mail", "arbeiten", "warn"], ["pc", "Rechner", "arbeiten", "ok"], ["db", "Datenbank", "daten", "ok"], ["code", "Code-Ablage", "bauen", "warn"], ["store", "App Store", "bauen", "ok"],
        ["app1", "Beispiel-App", "apps", "ok"], ["app2", "Zweite App", "apps", "bad"], ["ch", "Kanal", "kanaele", "ok"], ["ai", "KI-Dienst", "ki", "ok"], ["job", "Aufgabe", "auto", "ok"]]
        .map(([id, name, island, check]) => ({ id, name, island, check, note: "Beispiel", cost: null, limit: null, twofa: null, owner: null, why: check === "ok" ? null : "Beispiel für einen Hinweis." })),
      edges: [["pc", "du"], ["db", "du"], ["code", "du"], ["store", "du"], ["ch", "du"], ["ai", "du"], ["app1", "db"], ["app1", "code"], ["app1", "store"], ["app2", "db"], ["app2", "ai"], ["ch", "app1"], ["job", "pc"]],
    },
    goal: { target: 100000, items: [{ name: "Beispiel-Abo", price: 10, max: 20000, step: 100, start: 3000, note: "CHF 10 pro Jahr" }, { name: "Beispiel-Kurs", price: 50, max: 2000, step: 10, start: 400, note: "CHF 50 pro Kurs" }] },
  } };
}
export const now = async () => ({ updated_at: ago(3), now: {
  chats: [{ title: "Beispiel-Reel A", step: "Probebilder prüfen" }, { title: "Beispiel-App", step: "Neue Fassung testen" }, { title: "Beispiel-Reel mit einem langen Titel, der umbricht", step: "Stimme und Bild zusammensetzen und danach alles nochmals anschauen" }],
  waiting: ["Beispiel-Reel B", "Beispiel-Reel C"], gpu: { name: "Beispiel-Reel D", since: ago(130), waiting: 4, pause: null },
} });
export async function weeks() {
  const reels = Array.from({ length: 16 }, (_, i) => ({ media_id: `d${i}`, day: day(0), permalink: "https://www.instagram.com/", caption: `Beispiel-Reel ${i + 1}: eine Frage?`, posted_at: ago(60 + i * 16 * 60), views: 900 + ((i * 731) % 2600) + (i === 3 ? 9000 : 0), skip: 40 + (i % 7) * 3, saved: 2 + i, shares: 3 + (i % 5) }));
  return { reels, snaps: reels.map((r) => ({ media_id: r.media_id, slot_h: 24, views: Math.round(r.views * 0.8) })), followers: Array.from({ length: 18 }, (_, i) => ({ day: day(17 - i), followers: 300 + i * 9 })), note: { week: "2026-01-05", body: "**Muster:** eine Frage an den Zuschauer.\n\n1. Beispiel für eine Änderung" }, notesReady: true };
}
