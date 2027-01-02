# Nutzer-Übersicht Downwind: Entwurf Datenschutz und App Privacy

Entwurf von Claude, 2.1.2027, keine Rechtsberatung. **Von Christoph freigegeben am 2.1.2027** («ja»): kommt zusammen mit dem ersten App-Update (Datenschutzseite, App Privacy, Privacy Manifest am selben Tag). Die Nutzer-Übersicht im Cockpit wird vorher gebaut, aber erst an diesem Tag eingeschaltet.
Anlass: Christoph will im Cockpit pro Nutzer sehen, wie aktiv er ist (Auftrag über Chief of Staff, 2.1.2027).

## 1. Neuer Absatz Datenschutzerklärung

Kommt in `docs/datenschutz-entwurf.md` nach «Who sees what» und auf flydownwind.ch/privacy und /de/privacy.

### English

**Usage statistics for running Downwind**

To understand how Downwind is used and to improve it, the operator (Christoph Umbricht) sees an internal overview,
per pilot: when the account was created and was last active, the number of flights and flight hours, the last flight,
the number of aircraft, clubs and wingmen, the airfields of your flights, flights per month, which parts of the app you
use (logbook, challenges, photos), whether you use an iPhone or an Android phone, and the feedback you sent us.

- Only the operator sees this overview. It is not shown to other pilots and not shared with anyone.
- It does not include GPS tracks, chat messages or your e-mail address.
- It is computed from the data Downwind stores anyway. We use no third-party analytics and no tracking.
- Legal basis: our legitimate interest in running and improving the app (revDSG; for users in the EU Art. 6(1)(f) GDPR).
- You can object at any time by writing to [e-mail]. We then leave your account out of the overview.

### Deutsch

**Nutzungsstatistik für den Betrieb von Downwind**

Damit wir verstehen, wie Downwind genutzt wird, und die App verbessern können, sieht der Betreiber (Christoph Umbricht)
eine interne Übersicht, pro Pilot: wann das Konto erstellt wurde und zuletzt aktiv war, die Anzahl Flüge und Flugstunden,
den letzten Flug, die Anzahl Flugzeuge, Vereine und Wingmen, die Flugplätze deiner Flüge, die Flüge pro Monat, welche
Teile der App du nutzt (Flugbuch, Challenges, Fotos), ob du ein iPhone oder ein Android-Handy nutzt, und das Feedback,
das du uns geschickt hast.

- Nur der Betreiber sieht diese Übersicht. Andere Piloten sehen sie nicht, und wir geben sie niemandem weiter.
- Sie enthält keine GPS-Spuren, keine Chat-Nachrichten und nicht deine E-Mail-Adresse.
- Sie wird aus den Daten berechnet, die Downwind ohnehin speichert. Wir nutzen keine Analyse-Dienste von Dritten und kein Tracking.
- Rechtsgrundlage: unser berechtigtes Interesse am Betrieb und an der Verbesserung der App (revDSG; für Nutzer in der EU Art. 6 Abs. 1 lit. f DSGVO).
- Du kannst jederzeit widersprechen, mit einer Mail an [E-Mail]. Dann nehmen wir dein Konto aus der Übersicht.

### Satz, der sich ändert

Heute: «We do not sell data, we show no ads, and we use no analytics or tracking.»
Neu: «We do not sell data, we show no ads, and we use no third-party analytics and no tracking.»
(Deutsch: «Wir verkaufen keine Daten, zeigen keine Werbung und nutzen keine Analyse-Dienste von Dritten und kein Tracking.»)

## 2. App Store Connect → App Privacy (trägt Christoph selbst ein)

Apple nennt das Auswerten des Nutzerverhaltens durch den Entwickler «Analytics», auch ohne fremde Dienste. Änderungen:

| Datentyp | Heute | Neu |
|---|---|---|
| User Content → Other User Content (Flüge) | App Functionality | App Functionality **+ Analytics** |
| Identifiers → User ID | App Functionality | App Functionality **+ Analytics** |
| Identifiers → Device ID (Push-Token, daraus iPhone/Android) | App Functionality | App Functionality **+ Analytics** |
| Contact Info → Name | App Functionality | App Functionality **+ Analytics** |
| **Usage Data → Product Interaction** (genutzte Funktionen) | nicht erhoben | **neu:** Linked to the user = Yes, Tracking = No, Zweck **Analytics** |

Unverändert: Tracking = No bei allen Typen, Precise Location nur App Functionality (die Übersicht zeigt keine Spuren),
Email Address nur App Functionality (die Übersicht zeigt keine Mail-Adressen).
In `docs/appstore/app-privacy.md` und im Privacy Manifest `ios/App/App/PrivacyInfo.xcprivacy` dasselbe nachführen
(Downwind-Chat), sonst passen Manifest und Store-Angaben nicht zusammen.

## 3. Was für den Bau daraus folgt

- Widerspruch: eine Ausschlussliste wie bei den Testkonten, damit «aus der Übersicht nehmen» wirklich geht.
- Keine E-Mail-Adressen, keine GPS-Spuren, keine Chat-Inhalte in der Übersicht.
- Reihenfolge: Christoph gibt den Text frei → Downwind-Chat veröffentlicht die Datenschutzseite → Christoph trägt App Privacy ein → dann erst wird die Übersicht gebaut und gezeigt.
