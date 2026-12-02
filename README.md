# Smartys M3U Player — Samsung Tizen

Native Smart-TV-App für Samsung-Geräte (Tizen, ab Baujahr 2018): IPTV-Player mit
Live-TV, Filmen und Serien, EPG, Suche, Jellyfin-Anbindung und Kamera-Ansicht.

Reines HTML/CSS/JavaScript, kein Framework, kein Build-Schritt — das Widget wird
in Tizen Studio gepackt und als `.wgt` installiert.

**Aktuelle Version:** 1.5.192 (`config.xml` → `<widget version>`, `js/app.js` → `APP_VERSION`)

## Funktionen

- Live-TV mit Gruppen, Suche, Favoriten und Vorschaufenster
- Filme & Serien (VOD) mit Postern, Beschreibung, IMDb-Infos und Weiterschauen
- EPG-Raster, Suche über alle Bereiche, Merken-Liste
- Jellyfin-Server anbinden — lokale Filme und Serien erscheinen in den normalen Listen
- Kameras: einzelne Kamera, Kachel-Raster und Kamera-Wand als **ein** Sammel-Stream
  (mit Latenz-Ausgleich an die Live-Kante)
- Einstellungen als Kachel-Startseite, Kindersicherung, Bildschirmschoner, Schriftgröße
- Fernbedienung-first: Steuerkreuz, OK, Zurück, Farbtasten

## Installation

1. Am TV **Developer Mode** aktivieren (Apps → Developer Mode → ON → Neustart) und die
   **Passphrase** notieren.
2. In Tizen Studio den **Device Manager** öffnen, den TV mit `<IP>:26101` hinzufügen und
   die Passphrase bestätigen.
3. Paket installieren:

```bash
tizen install -n SmartysIPTV-tizen-1.5.192.wgt -t <Geräte-ID>
tizen run -p SmartysIPT.SmartysIPTV -t <Geräte-ID>
```

Ausführliche Anleitung mit Fehlerliste:
<https://forum.smartys.tech/d/21-installationsanleitung-samsung-tizen-developer-mode-smartys-m3u-player>
· Download: <https://player.smartys.tech/download/player_tizen>

## Projektstruktur

```
config.xml          Tizen-Manifest (Version, Rechte, Icons)
index.html          Aufbau der Ansichten
css/style.css       Gestaltung (eine Schriftgrößen-Skala für die ganze App)
js/app.js           Anwendungslogik (Live, VOD, EPG, Kameras, Einstellungen)
js/api.js           Xtream-API (Kategorien, Streams, Serien, EPG)
js/playback.js      Wiedergabe (HLS, Fehler-Recovery, OSD)
js/platform-shim.js Tastensteuerung der Fernbedienung / Fokus
js/identity.js      Geräte-Kopplung, Profil, Player-ID
js/state.js         Zustand, Speicher (localStorage)
js/ui.js            Rendering und Navigation
js/hls.min.js       HLS.js (MIT)
```

`*.p12`, `*.pwd`, `certpw.txt`, `*.wgt`, `author-signature.xml` und `signature1.xml`
sind Signatur- und Build-Artefakte und werden nicht versioniert (siehe `.gitignore`).

## Lizenz

MIT — siehe [LICENSE](LICENSE).
