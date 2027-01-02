# Projekt-Status fürs Cockpit (`cockpit-status.json`)

Seit 1.1.2027 (Christoph: Dockside als Projekt mit eigenem Reiter). Ein Projekt ohne eigene Datenbank pflegt eine Datei `docs/cockpit-status.json` in seinem Ordner. Der Studio-Lauf am Gaming-PC (Windows-Aufgabe «QNH Studio-Lauf», alle 5 Minuten) prüft sie und lädt sie hoch, das Cockpit zeigt sie im Reiter des Projekts.

- Welche Projekte: `PROJECT_FILES` in `scripts/project-status.mjs`.
- Ablage: Tabelle `leitstand` in QNH Core, Zeile `machine = "projekt-<id>"` (nur Admins, keine eigene Migration).
- Prüfen ohne Hochladen: `npm.cmd run projekt -- dockside`. Sofort hochladen: `npm.cmd run projekt -- dockside --upload`.
- Fehler in der Datei: nichts wird hochgeladen, das Cockpit zeigt den letzten gültigen Stand. Der Befehl nennt die Fehler.

## Regeln

- **Keine Passwörter, Schlüssel oder Tokens.** Felder mit Namen wie `password`, `passwort`, `token`, `secret`, `key` werden abgelehnt, ebenso URLs mit Zugangsdaten (`https://user:pw@…`). Für einen Link mit Passwort: `"note": "Passwort im iPhone-Passwortspeicher"`.
- Das Cockpit-Repo ist öffentlich, die Datei aber nicht: sie bleibt im Projektordner und geht nur in die Datenbank.
- Texte Deutsch, kurz, ohne Striche als Satzzeichen. Daten als `YYYY-MM-DD`.
- Höchstens 100 kB. Felder, die das Cockpit nicht kennt, werden ignoriert. Alle Blöcke ausser `version` und `updated_at` sind freiwillig.

## Format (version 1)

```json
{
  "version": 1,
  "updated_at": "2027-01-01T18:30:00+01:00",
  "summary": "Ein, zwei Sätze zum Stand.",
  "releases": [
    { "id": "R20.1", "state": "live", "date": "2027-01-01", "title": "Kurzer Titel", "notes": ["Was neu ist"] },
    { "id": "R21", "state": "next", "date": "2027-01-01", "title": "…" },
    { "id": "R22", "state": "planned", "date": "2027-01-02", "title": "…" }
  ],
  "links": [
    { "label": "Spiel (Testfassung)", "url": "https://….pages.dev", "note": "Passwort im iPhone-Passwortspeicher" },
    { "label": "Artefakt", "url": "https://claude.ai/…" }
  ],
  "schedule": [
    { "date": "2027-01-17", "title": "Feature-Stopp" },
    { "date": "2027-01-18", "end": "2027-01-24", "title": "Testwoche" },
    { "date": "2027-01-25", "title": "Expedition" }
  ],
  "panel": {
    "scale": 10,
    "rounds": [
      { "round": "R20", "date": "2027-01-01", "scores": { "Gesamt": 7.5, "Grafik": 8, "Spielgefühl": 7 }, "note": "…" }
    ]
  },
  "bug_classes": [
    { "name": "Fehlerklasse von Christoph", "open": 2, "fixed": 5, "note": "…" }
  ],
  "budgets": [
    { "label": "ElevenLabs", "used": 10892, "limit": 40000, "unit": "Credits", "period": "Januar 2027" }
  ],
  "open": [
    { "title": "Offener Punkt", "who": "christoph", "due": "2027-01-05", "note": "…" }
  ],
  "milestones": [
    { "date": "2027-01-02", "title": "R22 mit Orville", "state": "done", "area": "Release" },
    { "date": "2027-01-03", "end": "2027-01-17", "title": "Bauarten", "state": "next", "area": "Module" },
    { "date": "2027-01-18", "end": "2027-01-24", "title": "Testwoche", "state": "planned", "area": "Test" }
  ],
  "gates": [
    { "id": "G1", "date": "2027-01-17", "title": "Feature-Stopp", "criteria": [{ "text": "Alle Tests grün", "done": true }, { "text": "Alle Module fertig", "done": false }] },
    { "id": "G3", "date": null, "title": "Verkauf", "criteria": [{ "text": "Verkaufsweg und Preis", "done": false }] }
  ],
  "areas": [
    { "name": "Module", "done": 3, "total": 8 }
  ]
}
```

- `releases[].state`: `live` (läuft), `next` (kommt als Nächstes), `planned`, `done` (abgelöst). Das Cockpit zeigt live und next oben.
- `links[].url`: nur `https://`.
- `panel.scale`: Höchstnote (zum Beispiel 10); `scores` frei benannt, Zahlen. Neueste Runde zuletzt oder zuerst, das Cockpit sortiert nach `date`.
- `open[].who`: `christoph` oder `claude`.
- `milestones[]` (seit 2.1.2027, Block «Plan»): `date`, freiwillig `end` (Enddatum, eingeschlossen), `title`, `state` (`done` grün, `next` petrol, `planned` grau), `area`. Am Computer ein Balken pro Meilenstein mit einer Linie «heute», am Handy ein senkrechter Zeitstrahl. Sobald es Meilensteine gibt, fällt die Karte «Zeitplan» (`schedule`) weg.
- `gates[]`: `id` (zum Beispiel `G1`), `date` oder `null` (Datum offen), `title`, `criteria[]` mit `text` und `done` (true/false). Am Computer eine gestrichelte Linie im Zeitstrahl und eine Karte mit den Kriterien (✓ erfüllt, ○ offen); am Handy eine Raute mit «N von M erfüllt» und dem ersten offenen Kriterium. «Bis G1» oben zählt die Tage bis zum nächsten Gate, das noch nicht erfüllt ist.
- `areas[]`: `name`, `done`, `total`. Wird geprüft und gespeichert, aber noch nicht angezeigt.
- Am Handy zeigt «Wartet auf dich» alle `open` mit `who: "christoph"` (3 sichtbar, «und N weitere»), rechts `due` oder eine kurze `note` wie «5 Min».
