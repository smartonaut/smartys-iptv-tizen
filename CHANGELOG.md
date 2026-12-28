# Changelog — Smartys Player (Tizen)

Alle Fassungen im Überblick, neueste oben. Jede Fassung ist als `.wgt` auf
player.smartys.tech (`/download/player_tizen`) ausgeliefert.

## 1.5.216 — 28.12.2026

**Jellyfin-Bibliothek aktualisiert sich jetzt von selbst.**

Tizen hält die App wochenlang im Speicher, und `jfVodLaden()` lief bisher
NUR beim App-Start (zusätzlich einmal, wenn die Liste komplett leer war).
Neuzugänge in Jellyfin — z. B. „Die Tribute von Panem: Sunrise on the
Reaping“ (28.12.) — tauchten darum im TV-Player nie auf, obwohl der Browser
sie abspielte.

Fix: `state.jfZeit` merkt den Zeitpunkt jedes erfolgreichen Ladens. Beim
Wechsel auf den Filme-/Serien-Tab wird die Liste jetzt nachgeladen, wenn sie
leer ist oder älter als 5 Minuten (TTL 300 s). Jeder Ladevorgang meldet sich
zudem per Telemetrie (`JF-LADEN Filme=… Serien=…`, Listener `192.168.1.86:9999`).

## 1.5.215 — 26.12.2026

**Diagnose-Blocker behoben: die App-Telemetrie war blind.**

`platform-shim.js` ist ein IIFE (`(function(){ … })();`). `tel`, `tel1` und
`telNow` waren damit nur **innerhalb** des Shims sichtbar. Jeder Aufruf aus
`app.js` lief stumm ins Leere (`typeof tel1 === "function"` → false) bzw. in
ein leeres `catch{}`. Im Access-Log kamen deshalb seit Monaten nur
Shim-Meldungen an (`key …`, `BOOT …`, `SEL=…`), aber **nie** `SHOW`,
`VOD-OK`, `VOD-SEEK`, `VOD-HEIL`, `VOD-PAUSE`, `VOD-AUS`, `RESUME-*`,
`LIVE-AUS` — die Fehlersuche am TV war blind.

Jetzt werden `tel`, `tel1`, `telNow` (und `telURL`) explizit auf `window`
gelegt. Gegenprobe nach dem Start auf beiden TVs: `SHOW view-home` kommt an.

## 1.5.214 — 26.12.2026

Stufe 1 des Optimierungsplans (`docs/OPTIMIERUNGSPLAN.md`), P0-1 bis P0-15.

- **Medien-Listener werden abgeräumt.** Der `<video>`-Knoten lebt die ganze
  App; `once:true`-Handler verschwanden nur, wenn das Ereignis feuerte — bei
  einer toten MKV nie. Dann seekte der alte `doSeek`-Closure im **nächsten**
  Titel auf die Position des vorherigen, und `heilen()` stapelte bis zu drei
  Seeks. Neu: zentrale Liste (`vidAn`/`vidListenerRaum`), Abräumen bei jedem
  Start und in `stopPlayback`; jeder Handler prüft `currentPlayback`.
- **Kein Seek in Dateien ohne Länge.** Provider-MKVs liefern
  `duration = Infinity/NaN`; der Resume-Seek dorthin ließ das Bild stehen.
  Jetzt `isFinite`-Prüfung, `try/catch`, und bei fehlender Länge bewusst
  Start bei 0 (`VOD-SEEK-SKIP`).
- **Heilung eskaliert** (1. Versuch `letzterPos-3`, ab 2. Position 0) und
  hängt nicht mehr bei fehlendem `loadedmetadata` fest (15-s-Notausstieg).
- **VOD-Fehler werden sichtbar:** `errFn` schweigt nur noch 8 s (Anlauf),
  danach heilt es auch bei `readyState < 2` — vorher: schwarzer Schirm.
- **EPG lädt nie während der Wiedergabe** (`anbieterSperre` wird endlich
  gesetzt) und nur noch **einmal gleichzeitig** (Single-Flight-Promise,
  zusätzlich 3-Minuten-Frische). Vorher starteten zwei 1500-ms-Timer je
  Unlock plus Tab-/Cache-Pfade — zwei Worker, zwei 60–100-MB-Downloads, und
  bei `max_connections=1` wurde der laufende Stream gekappt.
- **Kein Zoom-Relayout mehr bei jedem Ansichtswechsel.** `show()` schrieb
  über `__tizenFontAnwenden()` `body.style.zoom` — das skalierte das ganze
  Dokument neu. Nur noch beim Start/Stufenwechsel.
- **Hintergrund-Verlauf ohne `fixed`** (CSS): pixelgleich, aber kein
  Vollbild-Repaint bei jedem Scroll einer Liste.
- **Navigation: Kandidatenliste gecacht.** Vorher pro Pfeiltaste
  `querySelectorAll` über 18 Selektoren + `getComputedStyle`/`offsetWidth`
  pro Treffer (Layout-Flush je Taste). Jetzt Cache über Ansicht + Knotenzahl,
  harte Neusammlung nur wenn das aktuelle Element fehlt.
- **Geister-Stream verhindert:** der 12-s-Fallback prüft jetzt
  `currentPlayback`/Ansicht; ZAP-Prefetch prüft im Timer erneut, bricht in
  `playLive`/`playVod`/`stopPlayback` ab und liest keine `responseText`-Kopie
  des Videostroms mehr.
- **Live-Reconnect mit Backoff und Obergrenze** (nach 8 Versuchen Hinweis
  statt Endlosschleife); **qrweb-Poller** läuft nicht mehr endlos gegen den
  toten Port 8080 (Fehlversuche zählen, während Wiedergabe aus).
- **„Cache leeren" wirkt:** eine geteilte IndexedDB-Verbindung, die vor dem
  Löschen geschlossen wird — vorher blockierte `deleteDatabase` und meldete
  trotzdem Erfolg.
- **Start abgesichert:** `init()` gegen Doppel-Ausführung gesperrt,
  `ensureIdentity()` mit Fehlerzweig (vorher schwarzer Schirm ohne Meldung),
  Fokus-Timer mit Ansichtsprüfung, `i18nApply` an der richtigen Stelle.

## 1.5.213 — 26.12.2026

- **VOD-Brotpfaden:** `VOD-OK`/`VOD-SRC`/`VOD-META`/`VOD-PLAY`/`VOD-SEEK`
  melden jeden Schritt der Wiedergabe-Startup-Kette sofort (neues `telNow`,
  ungebatcht). Ein nativer Crash reissd die 400-ms-Batch-Queue mit — deshalb
  war in 210–212 kein einziges VOD-Ereignis im Log. Die letzte Zeile vor
  dem Aus ist jetzt die Todesstelle.
- **Heilen ohne Wieder-Crash:** Der Watchdog sucht nur noch an Positionen
  zurück, die nachweislich liefen (letzterPos>10). Crasht direkt der
  Resume-Seek (MKV ohne Cues), startet die Heilung bei 0 statt denselben
  toten Seek dreimal zu wiederholen.
- **EPG-Ruhephase im Player:** XMLTV-Nachzug laeuft nie parallel zur
  Wiedergabe; memguardTick macht im Player nur den billigen Heap-Wert.

## 1.5.211 — 26.12.2026

- **Resume writes gedrosselt:** `ontimeupdate` speicherte die komplette
  Resume-Karte (JSON + synchrones localStorage) mehrfach pro Sekunde —
  Dauerlast auf TV-Hardware, äussert sich als Bild-Hacken während
  Wiedergabe. Jetzt max. alle 15 s; `onpause`/`onended` schreiben sofort.
- **Speicherentspannung im Player:** 8 s nach VOD-Start wird die verdeckte
  Listen-/Poster-/EPG-Last abgebaut (`memCleanup(1)`), die die
  Hardware-Pipeline beim MKV-Puffern bremste. `homeViewsFrisch()` baut beim
  Zurückkehren alles wieder auf.
- **VOD-Watchdog gegen Eigen-Pause:** Tizen-VOD hat keine Nutzer-Pause;
  pausiert das Video von selbst (defekter MKV-Seek ohne Cues, verschluckte
  Pipeline), wird erst re-played, dann geheilt (`VOD-PAUSE`-Telemetrie).

## 1.5.210 — 26.12.2026

- **VOD-Watchdog:** Serien/Filme liefen nativ ohne jede Fehler- oder
  Standbildbehandlung (nur Live hatte wdTick). Riss die Provider-Verbindung,
  blieb schwarzes Bild stehen und der TV warf die App. Jetzt: Stillstand
  >15 s oder Player-Fehler -> Quelle neu laden, auf gemerkte Position
  zurueck, max. 3 Heilungsversuche, danach sauber zur Startseite.
- **Resume bei direktem Episoden-Klick:** Der Klick in der Staffelliste
  startete IMMER bei 0 - die gemerkte Position wurde nie abgefragt (nur der
  Queue-Pfad fragte). Nach einem Absturz ging die Folge dadurch von vorne
  los. Jetzt Fortsetzen-Rueckfrage wie im Queue-Pfad und bei Filmen.
- **Telemetrie oeffentlich:** `TEL_URL` zeigte auf eine LAN-IP (nur im
  eigenen Netz nutzbar, bei Fremd-TVs lief sie ins Leere). Geht jetzt auf
  `player.smartys.tech/probe`; VOD-Heilungen melden `VOD-STALL`/`VOD-HEIL`
  mit Position und Episode.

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
