# Beitragspaket – Format

Ein **Paket** ist ein Ordner oder eine `.zip`-Datei mit einer `post.json` und den Bildern bzw. Videos. Im Cockpit unter **Social → Paket importieren** auswählen (bei einem Ordner alle Dateien im Ordner markieren, oder die .zip).

Ein Paket wird **immer als Entwurf** angelegt. Freigeben bleibt dein eigener Klick im Cockpit.

Damit lassen sich Beiträge z. B. im Claude-Chat vorbereiten (Text, Hashtags, Bilder) und ohne Abtippen ins Cockpit übernehmen.

## Inhalt

```
mein-beitrag/
├── post.json
├── 1.jpg
└── 2.jpg
```

### post.json

```json
{
  "account": "downwind/instagram",
  "kind": "carousel",
  "caption": "Fünf Dinge, die dein Flugbuch für dich erledigt.\n\n1. Blockzeiten …",
  "first_comment": "#ppl #flugbuch #generalaviation",
  "alt": ["Startseite von Downwind", "Das Flugbuch mit 90-Tage-Anzeige"],
  "suggested_time": "2026-10-30T18:00",
  "media": ["1.jpg", "2.jpg"],
  "todo": "Am Vortag: Story mit Umfrage-Sticker
Nach dem Posten: @exploring_the_skies markieren"
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `account` | ja | `app/plattform`, z. B. `downwind/instagram`, `secondseat/instagram`, `leesidelab/youtube`. Muss im Cockpit als Konto verbunden sein. |
| `made_for_kids` | nein | Nur YouTube: `true` = Video «für Kinder» (COPPA). YouTube schaltet dann Kommentare und personalisierte Werbung ab, darum ohne `first_comment`, Antwort und Quiz. Standard `false`. Für die Kindersendung «Flughafen Wolkenhof». |
| `title` | bei YouTube | Videotitel, höchstens 100 Zeichen. Bei YouTube ist `caption` die Beschreibung (höchstens 5000 Bytes; ab 15 Hashtags eine Warnung, bei mehr als 60 ignoriert YouTube alle). |
| `kind` | ja | `image` (ein Bild), `carousel` (2–10 Bilder/Videos), `reel` (ein Video), `story` (ein Bild oder Video) |
| `caption` | nein | Text, höchstens 2200 Zeichen, höchstens 30 Hashtags (ab 15 gibt es eine Warnung). Zeilenumbruch als `\n`. Bei Stories ignoriert. |
| `first_comment` | nein | Erster Kommentar nach dem Veröffentlichen (z. B. die Hashtags). Bei Stories ignoriert. |
| `first_comment_reply` | nein | Antwort auf den eigenen ersten Kommentar, z. B. die Auflösung einer Quizfrage. Das Cockpit schreibt sie **automatisch** als Antwort unter den ersten Kommentar, `first_comment_reply_after_hours` Stunden nach dem Veröffentlichen. Braucht einen `first_comment`, höchstens 2200 Zeichen, nicht bei Stories. Wird mit dem Beitrag freigegeben und danach nicht mehr geändert. |
| `first_comment_reply_after_hours` | nein | Nach wie vielen Stunden die Antwort kommt: 0.5 bis 72, Standard **4**. |
| `quiz_answer` | nein | Quiz: Stichwörter oder Zahlen, an denen das Cockpit eine richtige Lösung erkennt, z. B. `["standard air", "ISA", "standard atmosphere"]` (oder als Text mit Komma). Ganze Wörter, Gross/klein und Akzente egal. Braucht die Frage im `first_comment`. |
| `quiz_correct_replies` | nein | 1 bis 5 kurze, vorbereitete Antworten (je höchstens 300 Zeichen), z. B. `["Spot on 👏", "Exactly, standard air 👌"]`. Wer richtig antwortet, bekommt eine davon automatisch, zufällig gewählt: einmal pro Person und Beitrag, nur in den ersten 72 Stunden. Falsche oder unklare Antworten bleiben für dich unter «Kommentare». |
| `alt` | nein | Alternativtext für Screenreader: ein Text für alle Bilder oder eine Liste in der Reihenfolge von `media`. Nur Bilder. |
| `suggested_time` | nein | Vorschlag für den Zeitpunkt. `2026-10-30T18:00` = **Schweizer Zeit**; mit Zeitzone (`2026-10-30T18:00:00+01:00`) wird diese genommen. Ohne Angabe: morgen 18:00. |
| `media` | ja | Dateinamen im Paket, in der gewünschten Reihenfolge. |
| `cover` | nein | Nur bei `reel`: Titelbild (JPEG) im Paket. |
| `todo` | nein | Was du selbst in der Instagram-App erledigen musst (Story mit Sticker, Personen markieren, Standort, Werbung …), Zeilen mit `
| `user_tags` | nein | Personen auf Bildern markieren: `[{ "media": 1, "username": "exploring_the_skies", "x": 0.5, "y": 0.9 }]`. `media` = Nummer der Datei in `media` (ab 1, Standard 1), `x`/`y` = Position 0–1 (Standard 0.5 / 0.9 = unten Mitte). Nur Bilder in `image`/`carousel`, höchstens 20 pro Bild. Im Editor beim Bild unter «Markieren» änderbar. |
| `topic` | nein | Thema für **Social → Themen**, z. B. `"Föhn"`, `"Vereisung"`. Alle Beiträge eines Themenpakets (Wetter-Reels, Unfall-Story, Technik-Reel, YouTube-Shorts, Quiz-Storys) bekommen dasselbe Thema. Wird nicht veröffentlicht und lässt sich jederzeit ändern; eine Änderung zählt nicht als geändertes Paket. |
| `ai` | nein | `true`, wenn etwas mit KI erstellt ist – z. B. **KI-Stimme (ElevenLabs)**, KI-Musik, KI-Bild. Instagram zeigt dann «KI-Info» unter dem Namen. Nach dem Veröffentlichen **nicht mehr änderbar**. Selbst gerenderte Grafiken oder Musik aus Code brauchen es nicht. |
| `location` | nein | Standort: Name eines Ortes aus der Ortsliste im Cockpit (`"Flugplatz Birrfeld"`) oder `{ "id": "<Facebook-Seiten-ID>", "name": "…" }`. Nur Bild, Karussell, Reel (nicht Story). Unbekannter Name → Import ohne Standort, mit Hinweis. |
`. Wird nicht veröffentlicht; im Cockpit als Kasten «Selbst in Instagram erledigen» gezeigt und dort änderbar – auch nach dem Freigeben/Veröffentlichen. Beiträge der nächsten 2 Tage erscheinen damit unter «Heute». «Nichts – fertig.» blendet den Kasten aus. Web-Adressen werden zu Links mit «kopieren» (für Link-Sticker); «Bild s1-beta» (Muster `Bild <buchstabe><ziffern>-<name>`) wird ein Link zum Story-Bild – der Import lädt `<name>.jpg` aus dem Paketordner oder aus `downwind/docs/instagram/out/jpg/` hoch. |

### Dateien

| Art | Format |
|---|---|
| Bild im Feed (`image`, `carousel`) | **JPEG**, höchstens 8 MB, Seitenverhältnis **4:5, 1:1 oder 1.91:1** (empfohlen 1080 × 1350) |
| Story-Bild | JPEG, **9:16** (1080 × 1920) |
| Reel | **MP4** (H.264, AAC), **9:16**, 3 Sekunden bis 15 Minuten |
| Story-Video | MP4, 9:16, 3–60 Sekunden |
| Video im Karussell | MP4, 3–60 Sekunden |
| alle | höchstens 50 MB pro Datei (Supabase-Gratisplan), Paket zusammen höchstens 200 MB |

Das Cockpit prüft alles beim Import und zeigt Fehler im Editor an. Ein Paket mit Fehlern wird trotzdem als Entwurf angelegt, damit du es dort korrigieren kannst – freigeben lässt es sich erst, wenn alles stimmt.

### YouTube (Short)

```json
{
  "account": "leesidelab/youtube",
  "kind": "reel",
  "title": "Föhn: why is it 23 °C in Altdorf while Ticino gets rain?",
  "caption": "Part 1 of 3 – how the Alps turn a rainy south wind into warm, dry gusts.\n\n#foehn #aviationweather #pilot",
  "first_comment": "Where have you felt Föhn? 👇",
  "suggested_time": "2026-10-23T18:00",
  "media": ["1.mp4"]
}
```
- Nur `kind: "reel"` (ein Video). Hochformat bis 3 Minuten wird ein **Short**.
- `cover` wird bei YouTube nicht verwendet (das Titelbild eines Shorts wählt man in der YouTube-App).
- Den ersten Kommentar schreibt das Cockpit nach dem Hochladen; **anpinnen** geht nur von Hand in YouTube.
- Für Instagram und YouTube je ein eigenes Paket (eigener Ordner), z. B. `…-nebel-1` und `…-nebel-1-yt`.

### Hook-Test A/B/C (Instagram-Reels, ab Januar 2027)

Ein Reel kann bis zu zwei weitere Anfänge mitbringen: dasselbe Reel, nur die ersten Sekunden anders. A geht normal an alle raus. Nach A veröffentlicht das Cockpit B und C als **Trial Reels** (nur für Nicht-Follower, `graduation_strategy: MANUAL`, nie automatisch geteilt). Gewinner ist der Anfang mit den wenigsten Wischern in den ersten 3 Sekunden.

```json
{
  "account": "leesidelab/instagram",
  "kind": "reel",
  "media": ["reel.mp4"],
  "cover": "cover.jpg",
  "variants": [
    { "label": "B", "file": "hook-b.mp4", "hook_seconds": 3.5 },
    { "label": "C", "file": "hook-c.mp4", "hook_seconds": 2.8 }
  ]
}
```
- `label`: zuerst `B`, dann `C` (C nur mit B). Höchstens zwei.
- `file`: das **ganze** Reel mit dem neuen Anfang (MP4, 9:16, wie A), eine eigene Datei im Paket, nicht dieselbe wie A.
- `hook_seconds`: wie lang der neue Anfang ist, 1 bis 15 Sekunden. Das Studio zeigt von B und C nur diese Sekunden, in Schlaufe.
- Nur Instagram-Reels. Caption, Titelbild und KI-Info gelten für alle drei; B und C bekommen keinen ersten Kommentar.
- Ein Freigeben gilt für A, B und C zusammen. Nach der Freigabe sind B und C eingefroren wie das Video.
- Lehnt Instagram Trial Reels ab, bleibt A online, und beim Beitrag steht der Fehler pro Hook. B und C werden **nie** als normale Reels veröffentlicht.
- Zahlen: Social → Statistik → «Hook-Tests», oder `npm.cmd run social -- stats --json` (Feld `hook_tests`). Ein Gewinner steht erst fest, wenn jede Version 500 Aufrufe hat.
- Pakete ohne `variants` bleiben wie bisher. Nur der automatische Import (`npm run social -- import`) übernimmt B und C, nicht «Paket importieren» im Cockpit.

### Quizfrage mit Auflösung

```json
{
  "first_comment": "Quick quiz 🤔 Why 190 hPa and not 1013 minus 830, so 183? Answer below in a few hours.",
  "first_comment_reply": "In standard air the missing 1,707 m weigh about 190 hPa: 1013 at sea level, 824 at 1,707 m.",
  "first_comment_reply_after_hours": 4
}
```
- Die Frage steht als erster Kommentar unter dem Beitrag, die Auflösung kommt nach 4 Stunden als Antwort darunter (Instagram und YouTube).
- Im Cockpit siehst du beides in der Freigabe-Runde, auch den ungefähren Zeitpunkt. Mit «Freigeben» gibst du die Antwort mit frei.
- In der Liste steht danach «Antwort gesendet» oder, falls es nicht ging, der Grund. Dann liegt der Text unter «Kommentare» als Entwurf bereit und du schickst ihn mit einem Klick selbst.
- Gesendet wird höchstens einmal und nur unter unseren eigenen ersten Kommentar.
- Mit `quiz_answer` und `quiz_correct_replies` bekommt zusätzlich, wer die Frage richtig beantwortet, eine deiner vorbereiteten Antworten. Nie frei formuliert, nie auf ausgeblendete oder zurückgehaltene Kommentare. Alle anderen Antworten schreibst du selbst.

### Für das Digital Studio (optional)
Jeder importierte Entwurf erscheint auch im Studio (`docs/studio-paket.md`). Dafür kann das Paket mitbringen:
- `scenes.json` neben `post.json`: `[{ "id", "label", "start", "end" }]` in Sekunden, für die Zeitleiste und damit Marker bei einer neuen Fassung mitwandern.
- `"assumptions": ["…"]`: was Claude selbst entschieden hat und Christoph wissen soll.
- `"fps": 30`: Bildrate für «ein Bild vor/zurück».
- `"studio": "<slug>"`: gehört zu einem langen Video, das schon als Studio-Paket hochgeladen ist.

### Zurzeit ausgeschaltet (seit 23.10.2026)
- `todo` wird beim Import ignoriert: keine Aufgaben nach dem Posten mehr.
- Quiz- und Umfrage-Storys (Ordner mit `quiz` im Namen, Art `story`, z. B. `…-quiz-q` / `…-quiz-a`) werden nicht angelegt.
- Wieder einschalten: `IMPORT` in `src/social/package.js`.

## Vorlage für den Claude-Chat

> Bereite einen Instagram-Beitrag für **Downwind** vor (Brand-Profil: `C:\QNH\02_Apps\Downwind\app\docs\instagram\brand-profile.md`).
> Thema: … · Art: Karussell mit 3 Bildern · geplant für Donnerstag 18:00.
> Gib mir am Ende eine `post.json` im Format aus `C:\QNH\01_Firma\cockpit\docs\social-paket.md` und sag mir, welche Bilder ich als `1.jpg`, `2.jpg`, … in den Ordner legen soll.

## Automatisch importieren (Claude auf diesem PC)

Pakete im Ordner `pakete/` holt Claude selbst ins Cockpit – du musst nichts hochladen:

```
npm.cmd run social                 zeigt, was neu oder geändert ist (ändert nichts)
npm.cmd run social -- import       neue Pakete als Entwürfe anlegen, geänderte Entwürfe nachführen
npm.cmd run social -- import 2026-10-16-launch    nur dieses Paket (auch wenn der Zeitpunkt vorbei ist)
```

- Zeitpunkt = `suggested_time` aus dem Paket. Alles wird **Entwurf** – freigeben machst nur du (Social → **Freigabe-Runde**: ein Entwurf nach dem anderen prüfen, freigeben oder «Später freigeben»).
- Was schon importiert ist, merkt sich `pakete/.imported.json` (nur lokal). Eine `todo`-Notiz aus dem Paket kommt auch zu schon importierten (oder freigegebenen) Beiträgen, solange dort noch keine Notiz steht. Wird ein Paket später neu erstellt (z. B. besseres Bild), wird der Entwurf nachgeführt – aber **nicht**, wenn du ihn im Cockpit schon bearbeitet, freigegeben oder gelöscht hast.
- Pakete, die du früher von Hand importiert hast, werden am gleichen Text erkannt und nicht doppelt angelegt.
- Braucht die Anmeldung von `npm.cmd run roadmap -- login`.
- Zusätzlich läuft auf Christophs PC die Windows-Aufgabe **«QNH Social-Import»** (täglich 07:30 und beim Anmelden, `scripts/social-import-task.ps1`). Protokoll: `pakete/.import.log`. Abschalten: Windows-Taste → «Aufgabenplanung» → Aufgabe «QNH Social-Import» → Deaktivieren.
