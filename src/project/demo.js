// Invented sample status for ?demo (layout only, no real numbers).
export function demoStatus() {
  const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  return {
    updated_at: new Date(Date.now() - 40 * 60e3).toISOString(),
    data: {
      version: 1, updated_at: new Date(Date.now() - 45 * 60e3).toISOString(),
      summary: "Beispielstand: Release 20.1 läuft, am Abend kommt 21 mit dem neuen Handelsdock.",
      releases: [
        { id: "R20.1", state: "live", date: d(0), title: "Andockhilfe und Tonkorrekturen", notes: ["Andocken zeigt den Abstand", "Leisere Triebwerke"] },
        { id: "R21", state: "next", date: d(0), title: "Handelsdock", notes: [] },
        { id: "R22", state: "planned", date: d(1), title: "Ereignisse", notes: [] },
        { id: "R20", state: "done", date: d(-2), title: "Bauarten", notes: [] },
      ],
      links: [
        { label: "Spiel (Testfassung)", url: "https://example.pages.dev/", note: "Passwort im iPhone-Passwortspeicher" },
        { label: "Artefakt", url: "https://claude.ai/", note: "" },
      ],
      schedule: [
        { date: d(-1), end: "", title: "Release 20" },
        { date: d(16), end: "", title: "Feature-Stopp" },
        { date: d(17), end: d(23), title: "Testwoche" },
        { date: d(24), end: "", title: "Expedition" },
      ],
      panel: { scale: 10, rounds: [
        { round: "R18", date: d(-6), scores: { Gesamt: 6.5, Grafik: 7, Spielgefühl: 6 }, note: "" },
        { round: "R19", date: d(-4), scores: { Gesamt: 7, Grafik: 7.5, Spielgefühl: 6.5 }, note: "" },
        { round: "R20", date: d(-2), scores: { Gesamt: 7.5, Grafik: 8, Spielgefühl: 7 }, note: "Andocken fühlt sich jetzt richtig an." },
      ] },
      bug_classes: [
        { name: "Text hängt über den Rand", open: 1, fixed: 6, note: "" },
        { name: "Knopf reagiert nicht am Handy", open: 0, fixed: 3, note: "" },
      ],
      budgets: [{ label: "ElevenLabs", used: 12000, limit: 40000, unit: "Credits", period: "Januar" }],
      open: [
        { title: "Neue Stimme für den Funker anhören", who: "christoph", due: d(2), note: "" },
        { title: "Speicherstand am iPad prüfen", who: "claude", due: "", note: "" },
      ],
    },
  };
}
