# Changelog — Smartys Player (Tizen)

Alle Fassungen im Überblick, neueste oben. Jede Fassung ist als `.wgt` auf
player.smartys.tech (`/download/player_tizen`) ausgeliefert.

## 1.5.209 — 23.12.2026

- **Zusammenfuehrung der beiden Linien:** 1.5.203 (Film-Beschreibungen ueber
  TMDB/OMDb, Knoepfe Beschreibung/IMDb) und 1.5.207 (Panel-EPG-Ergaenzung) +
  1.5.208 (Logo oben rechts) liefen bis hierher auf getrennten Zweigen.
  Diese Fassung enthaelt beides; am Code der 1.5.208 hat sich nichts geaendert.
- Versionsstand im Paket: `config.xml` 1.5.209 = `js/app.js` `APP_VERSION` 1.5.209

## 1.5.208 — 17.12.2026

- **Logo oben rechts:** das Smartys-Logo sitzt jetzt rechts in der Kopfzeile
  (vor Profil und Einstellungen) statt links neben dem Titel. Der Titel beginnt
  am linken Rand, die Tab-Leiste wird nicht mehr verschoben.
- Reine Layout-Aenderung, keine Funktion geaendert.

## 1.5.207 — 06.12.2026

- **EPG-Lücken bei einzelnen Sendern geschlossen:** Provider-Daten und Panel-EPG
  werden zusammengeführt; das Panel ergänzt fehlende Sender, ohne vorhandene
  Provider-Daten zu ersetzen. Ein Panel-Fehler löscht das Provider-EPG nicht.
- Eine ungültige Provider-EPG-ID blockiert nicht mehr die Namenszuordnung;
  Aliasse wie Sky Cinema Premieren → Sky Cinema Premiere gelten auch hier.
- Regressionstest mit echter Panel-Datei für 19 gemeldete Standardsender.
- Alias **Deluxe Musik → Deluxe Music**; E! Entertainment und n-tv ebenfalls belegt.
## 1.5.203 — 05.12.2026

- **Beschreibung zu (fast) jedem Film**: der Anbieter liefert bei den meisten
  Titeln keinen Plot. Das Panel-Backend (`/api/v1/meta/search`) holt jetzt TMDB
  auf Deutsch (Standardtext) und OMDb/IMDb als zweite Quelle; serverseitig 7 Tage
  gecacht, in der App zusätzlich pro Titel im `localStorage` (max. 300).
  Release-Namen werden vorher gesäubert (`Film.Name.GERMAN.2023.1080p.WEB-DL` →
  `Film Name`).
- **Kein QR-Code mehr** für IMDb/Filmstarts: die Knöpfe heißen **„Beschreibung"**
  (Standard, TMDB deutsch) und **„IMDb"** (Note, Stimmen, Metascore, FSK,
  Laufzeit, Regie, Besetzung) und schalten die Quelle direkt im Detail um.
  Der gerade aktive Knopf ist hervorgehoben.
- Info-Chips (Note, Genres, Laufzeit) werden aus den Metadaten gefüllt, wenn der
  Anbieter keine liefert; Backdrop kommt von TMDB.
- Versionsstand im Paket: `config.xml` 1.5.203 = `js/app.js` `APP_VERSION` 1.5.203

## 1.5.202 — 04.12.2026

- **Player wieder randlos**: die generische View-Polsterung (12 px oben/unten,
  24 px links/rechts) legte einen schwarzen Rahmen um den Film — der Player
  bekommt jetzt `padding: 0`, das Videoformat bleibt erhalten (`object-fit: contain`).
- **Fortsetzen robuster**: Position wird zusätzlich beim Pausieren und beim
  Verlassen gesichert, und neben `resume__<profil>` liegt ein kleiner
  Einzeleintrag `resume_last__<profil>`. Ein fehlgeschlagener Schreibvorgang am
  großen Objekt kostet damit nicht mehr die Position ("Film beginnt von vorne").
  Die Fortsetzen-Liste wird auf 300 Einträge begrenzt (kein Quota-Stau).
- Film- und Serien-Detail lesen die Position über denselben Rückfall.
- Versionsstand im Paket: `config.xml` 1.5.202 = `js/app.js` `APP_VERSION` 1.5.202

## 1.5.201 — 04.12.2026

- **Suchfelder wieder per Fernbedienung erreichbar** (Live-TV, Filme, Serien):
  die Suchzeile ist jetzt eine feste Stufe der Pfeil-Navigation —
  Tab-Zeile → runter → Suche → runter → Sender/Raster, und zurück.
  Vorher war das Feld nur mit der Maus/Magic Remote zu treffen.
- **OK auf der Suchzeile öffnet das Feld samt Bildschirmtastatur**
  (das Feld selbst bleibt aus der Pfeil-Kette, damit die Tastatur nicht
  beim Durchlaufen aufgeht).
- **Shim:** `.settings-row`/Zeilen bekamen nie ein `tabindex` — der
  Lade-Handler stand außerhalb des Moduls (ReferenceError). Damit waren
  auch die Suchzeilen kein Ziel; behoben.
- Suchzeile hat einen sichtbaren Fokus-Rahmen.
- Versionsstand im Paket: `config.xml` 1.5.201 = `js/app.js` `APP_VERSION` 1.5.201

## 1.5.199 — ausgeliefert 03.12.2026

- **Player-ID und Pairing-Passwort deterministisch aus der Geräte-DUID** (Fallback
  Seriennummer): beide Werte bleiben bei Update und Neuinstallation gleich, kein
  neues Pairing pro Gerät; zusätzlich Spiegel auf `wgt-private` + `wgt-public`
- **Live-HLS auf Tizen 9 über hls.js**: Xtream antwortet per 302 auf einen anderen
  Host, die Segment-URLs sind relativ — der native Player bekam dadurch 403
- **Passwortfeld per OK fokussierbar** — die Tastatur öffnet direkt auf der Box
- `geraet.js`-Vorlage ohne feste ID (verhindert identische Player-IDs auf allen Geräten)
- Versionsstand im Paket: `config.xml` 1.5.199 = `js/app.js` `APP_VERSION` 1.5.199

## 1.5.192 — ausgeliefert 02.12.2026

- **Einstellungen als Kachel-Startseite**: Bild & Bedienung, Verbindung & Inhalte,
  Kameras & Streams, Sicherheit & System
- **Eine Schriftgröße**: Player und Menü ziehen dieselbe Größe, kein Springen mehr
- **Kamera-Wand als ein Sammel-Stream** mit Live-Kanten-Ausgleich
- **Kamera-Liste ohne Dubletten**, OK-Taste öffnet Kamera-Kacheln und Wand
- **Jellyfin** in Filme & Serien einsortiert, Kameras laden nach dem Einrichten sofort
- Versionsstand im Paket: `config.xml` 1.5.192 = `js/app.js` `APP_VERSION` 1.5.192

## 1.5.188

- Jellyfin-Inhalte in Filme & Serien, Diagnosezeile auf der Jellyfin-Seite

## 1.5.187

- Kameras ohne Dubletten; OK-Taste öffnet Kamera-Kacheln und Wand

## 1.5.182

- Kachel-Einstellungen (Bild & Bedienung, Verbindung & Inhalte,
  Kameras & Streams, Sicherheit & System)

## 0.1.1 — 29.10.2026

- Stabile Player-ID über DUID + Modell statt Zufalls-MAC (PLAYER-IDENTITY.md)

Fassungen vor 1.5.182 sind nicht einzeln dokumentiert — der Versionslog im Forum
(`forum.smartys.tech`, Thread „Installationsanleitung: Samsung Tizen") beginnt dort.

Signatur- und Build-Artefakte (`*.p12`, `*.pwd`, `certpw.txt`, `*.wgt`) liegen
nicht im Repository (siehe `.gitignore`); gebaut wird lokal mit `tools/`.
