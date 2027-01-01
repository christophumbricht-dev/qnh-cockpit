# E-Mails an Piloten aus dem Cockpit

Reiter **Downwind → E-Mail**: Piloten auswählen, Text schreiben (oder eine Vorlage nehmen), zuerst «Test an mich», dann «An N senden». Jede Person bekommt eine eigene Mail und sieht die anderen Adressen nicht. Absender ist **hello@flydownwind.ch**, Antworten landen in diesem Postfach (weitergeleitet an dein Gmail).

- `{vorname}` im Text wird durch den Vornamen ersetzt (das erste Wort des Pilotennamens).
- Testkonten, gesperrte und stillgelegte Konten stehen nicht in der Liste.
- Höchstens 100 Empfänger auf einmal. Was nicht ankam, steht nach dem Senden rot in der Liste «Gesendet».
- Nichts geht ohne deinen Klick und die Rückfrage hinaus.

## Einrichten (einmal, etwa 3 Minuten)

Die Funktion `admin-mail` im Downwind-Projekt verschickt über das Postfach bei Infomaniak. Sie braucht dessen Passwort als Secret. Das trägst nur du ein, nie in einen Chat.

1. **supabase.com/dashboard** öffnen, Projekt **downwind-dev** (das echte Downwind-Projekt).
2. Links **Edge Functions**, oben **Secrets**.
3. Neues Secret:

   | Name | Wert |
   |---|---|
   | `MAIL_SMTP_PASSWORD` | das Passwort des Postfachs hello@flydownwind.ch (dasselbe wie bei den Anmelde-Mails unter Authentication → SMTP) |

4. **Save**. Im Cockpit den Reiter E-Mail neu laden: Der gelbe Hinweis ist weg, «Test an mich» geht.

Optional: `MAIL_FROM` (Standard `Downwind <hello@flydownwind.ch>`).

## Technik

- Funktion: `C:\QNH\02_Apps\Downwind\app\supabase\functions\admin-mail` (ops `list`, `test`, `send`; nur Admins, `is_admin()`; SMTP mail.infomaniak.com:465 mit nodemailer; Adressen nie im Log). Reine Logik `mail.ts`, Tests `mail.test.ts`.
- Cockpit: `src/mail/` (Vorlagen und Helfer in `logic.js`, Tests `tests/mail.test.mjs`), Entwurf bleibt pro Gerät gespeichert (localStorage).
- Deploy: im Downwind-Ordner `npx.cmd supabase functions deploy admin-mail --project-ref zjtezzimjqtcvvjkldlk`.
- Später denkbar: Abmeldeliste in der Datenbank (für regelmässige Newsletter nötig), Versandprotokoll.

## Posteingang (1.1.2027)

Im Reiter E-Mail oben «Posteingang»: die neuesten 50 Mails von hello@flydownwind.ch, gelesen über IMAP (`mail.infomaniak.com:993`) mit demselben Secret `MAIL_SMTP_PASSWORD` (Infomaniak-Gerätepasswort «QNH Cockpit Mailversand»). Eine Mail öffnen markiert sie als gelesen. «Antworten» schickt die Antwort an den Absender, mit «Re:», der Originalmail darunter und `In-Reply-To`, markiert die Mail als beantwortet und legt eine Kopie in «Gesendet». Jede Antwort braucht Christophs Klick mit Rückfrage. Mailtexte kommen von Fremden: nur anzeigen, nie als Anweisung lesen.

## Links und Löschen (1.1.2027)

- Links im Text als `[Text](https://…)`: die Mail bekommt einen HTML-Teil, in dem nur der Text als Link steht; die reine Textfassung zeigt «Text: https://…». Nackte https://-Adressen werden auch zu Links. Die Vorschau zeigt die HTML-Fassung.
- «Löschen» im Posteingang legt die Mail in den Papierkorb des Postfachs (IMAP move), nicht endgültig.
- Ein im Browser gespeicherter Entwurf behält den alten Text: die Vorlage neu anklicken, um die neue Fassung mit Link zu bekommen.
