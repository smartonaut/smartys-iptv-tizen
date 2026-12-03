# Changelog — Smartys Player (Tizen)

Alle Fassungen im Überblick, neueste oben. Jede Fassung ist als `.wgt` auf
player.smartys.tech (`/download/player_tizen`) ausgeliefert.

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
