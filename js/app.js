"use strict";

/* =====================================================================
 *  Smartys M3U Player — webOS TV App
 *  v1.1.0 — Feature-Paritaet zur Android-App v0.8.6:
 *  - Sicherheits-Passwort ( verschluesselte M3U-Payload aus dem Panel,
 *    WebCrypto: PBKDF2-HMAC-SHA256 310k + AES-256-GCM, AAD
 *    "smartys-iptv-sec:"+PlayerID — identisch mit Android SecCrypto.kt)
 *  - Kategorie-Verwaltung: A→Z / Z→A, verschieben, umbenennen,
 *    ausblenden, Mehrfach-Markierung (MARKIERT = BEHALTEN)
 *  - Kanal-Verwaltung: FSK-18-PIN-Gate, sortieren, ausblenden
 *  - Elternschutz-PIN: Gate-Untertitel, PIN in Einstellungen entfernen
 *  - "Alle Kanäle" blendet ausgeblendete Kategorien aus (v0.8.5)
 *  - VOD: ausgeblendete Kategorien unter "Alle" gefiltert (v0.8.6)
 *  - Gruppe verwalten: OK HALTEN auf Gruppe/Sender, oder
 *    Einstellungen -> "Gruppen sortieren & ausblenden". Die
 *    MENUE-Taste ist am TV vom LG-Systemmenue belegt (key 275
 *    kommt dort nicht mehr an) und wird nicht mehr benutzt.
 *
 *  v1.2.0 — Nachziehen auf den Stand von Android v0.8.31 und Desktop 2.0.0:
 *  - Stillstands-Waechter fuer Live-TV (1-s-Takt, 15 s Anlauf, 3 s Stillstand
 *    -> Neuverbindung; nie bei VOD, nie bei pausierter Wiedergabe)
 *  - Puffer/Cache einstellbar (Auto oder 3-60 s), wirkt auf hls.js
 *  - Programm raster: 6-Stunden-Fenster ab jetzt, Klick startet den Sender
 *  - Staffel-Schlange: "Staffel abspielen", naechste Folge automatisch,
 *    Abspann-Hinweis 5 s vor Schluss
 *  - IMDb-/Filmstarts-Verweis als QR (Fernseher kann keine Links oeffnen)
 *  - Mehrzeilen-Modus: Kategorien nach Namen zusammengefasst
 *
 *  v1.3.0 — TV-Tuning fuer OLED65C17LB (webOS 6.5, Chrome 79, 2,6 GB RAM,
 *           davon dauerhaft < 200 MB frei, JS-Heap-Limit 747 MB):
 *  - Senderliste virtualisiert: vorher 8.017 DOM-Elemente (~24.000 Knoten),
 *     jetzt nur die sichtbaren Zeilen im DOM
 *  - Film-/Serien-Gitter virtualisiert: vorher bis zu 29.000 Poster-Elemente
 *     auf einen Schlag, jetzt zeilenweise nur der sichtbare Bereich
 *  - XMLTV-EPG-Fenster: nur -6 h bis +30 h behalten, Rohtext nach dem
 *     Parsen sofort fuer den GC freigeben
 *  - hls.js-Puffer-Bug behoben: maxBufferLength wurde vom eigenen
 *     Konfig-Objekt UEBERSCHRIEBEN (Einstellung wirkte nie); Puffer-
 *     Standard auf TV-Groesse abgesenkt (40 MB statt 60)
 *  - Speicherwaechter im Hintergrund (10-s-Takt): misst den JS-Heap,
 *     ab 62 % weiche Bereinigung (inaktive Ansichten leeren), ab 82 %
 *     kritisch (EPG-Daten verwerfen, laden bei Bedarf neu). Laueft ohne
 *     Unterbrechung der Wiedergabe; Zaehler in den Einstellungen sichtbar.
 *  - Bild-Start verschaerft: startPosition:-1 holt das Live-Ende sofort,
 *     kuerzere Manifest-Timeouts und Retries
 *  - Poster-Bilder mit loading="lazy" + decoding="async"
 *  v1.3.1 — SIPTV-Gefuehl-Paket:
 *  - Sofort-Start: Senderliste aus IndexedDB-Cache (2. Start in ~0,2 s),
 *    Netz frischt im Hintergrund nach, Listen wechseln lautlos
 *  - Zap-Prefetch: Fokus auf Sender waermt die Playlist beim Anbieter an,
 *    Bild erscheint beim Klick frueher
 *  - capLevelOnFPS: bei Rechendruck selbst auf leichtere Stufe schalten
 *    statt zu stottern
 *
 *  v1.4.0 — Wiedergabe-Pipeline nach SIPTV-Analyse: nativ zuerst.
 *  HLS laeuft direkt im <video>-Element ueber die LG-UMS-Hardware-
 *  Pipeline (Bild nach ~1,3 s statt 4,8 s, kein JS-Transmuxing).
 *  hls.js bleibt Fallback, VOD (mp4) spielt ab jetzt ebenfalls nativ.
 *
 *  v1.5.0 — Options- & Bedienungsausbau:
 *  - Gruppen-Verwaltung (Vollbild): alles markieren, Gewuenschtes
 *    auswaehlen, "Nur markierte zeigen" blendet den Rest aus; A-Z; fuer
 *    Live-TV, Filme und Serien
 *  - Vorschaufenster in der Senderliste: stilles Live-Bild + EPG mit
 *    Restlaufzeit und Fortschrittsbalken; abschaltbar
 *  - Merken (Watchlist) fuer Filme und Serien, eigener Tab
 *  - IMDb-Wertung/Genre/Laufzeit/Trailer im Film-Detail, Sterne im
 *    Serien-Detail; abschaltbar
 *  - Transparentes OSD: Titel, Uhrzeit, EPG, Laufzeitbalken mit Rest
 *  - Einstellungen aufgeraeumt (Puffer-Knopf raus), Systemstatus kompakt
 *
 *  Feature-Paritaet zur Android-/Desktop-App:
 *  Pairing, Live-TV, VOD (Movies/Series), EPG-Grid, Catch-up/Timeshift,
 *  Kindersicherung (PIN), Profile, Favoriten, Fortsetzen, TMDB.
 *  Backend:  panel.smartys.tech  (Pairing + Provider + TMDB-Proxy)
 *  Xtream:   player_api.php des jeweiligen Providers
 *  Wiedergabe: hls.js (Fallback natives HLS auf WebKit-Engines)
 * ===================================================================== */

var PANEL = "https://panel.smartys.tech";
var FAV_CAT = "__fav__";   /* Sonderwert fuer den Favoriten-Eintrag */
var APP_VERSION = "1.5.216";

/* Version dynamisch aus dem Paket lesen (config.xml) - nie wieder "1.5.61 webOS".
   Faellt bei Fehler auf APP_VERSION zurueck. */
function appVersionLaden() {
    try {
        var x = new XMLHttpRequest();
        x.open("GET", "config.xml", true);
        x.onload = function () {
            try {
                if (x.status !== 200 && x.status !== 0) return;
                var m = /<widget[^>]*\bversion="([^"]+)"/.exec(x.responseText);
                if (!m || !m[1]) return;
                if (m[1] === APP_VERSION) return;
                APP_VERSION = m[1];
                var about = document.getElementById("about-status");
                if (about) {
                    var prof = (typeof state !== "undefined" && state.activeProfile) || "default";
                    about.textContent = "Smartys Player " + APP_VERSION + " (Tizen) · Profil " + prof;
                }
            } catch (e) {}
        };
        x.onerror = function () {};
        x.send();
    } catch (e) {}
}


/* ---------------------------------------------------------------
 *  Demo-Modus (v1.5.18)
 *  Nur oeffentlich-rechtliche / staatlich finanzierte Sender, die
 *  ihren Live-Stream SELBST frei und ohne Login anbieten (SD).
 *  Gruppiert nach Land. Hier duerfen NUR legale, frei zugaengliche
 *  Streams stehen — keine Lines, keine Credentials, kein Premium.
 *  Vorbild: Enigma2/plugin/demo.py
 * --------------------------------------------------------------- */
var DEMO_CHANNELS = [
    /* Nur verifizierte, offiziell frei empfangbare Streams (22.11.2026 selbst per HTTP geprueft:
       200 + #EXTM3U). Laender-Gruppen entstehen automatisch aus dem Feld country. */
    { country: "Deutschland", name: "Das Erste", url: "https://daserste-live.ard-mcdn.de/daserste/live/hls/de/master.m3u8" },
    { country: "Deutschland", name: "ZDF", url: "https://zdf-hls-15.akamaized.net/hls/live/2016498/de/high/master.m3u8" },
    { country: "Deutschland", name: "3sat", url: "https://zdf-hls-18.akamaized.net/hls/live/2016501/dach/high/master.m3u8" },
    { country: "Deutschland", name: "ARTE", url: "https://artesimulcast.akamaized.net/hls/live/2030993/artelive_de/index.m3u8" },
    { country: "Deutschland", name: "phoenix", url: "https://zdf-hls-19.akamaized.net/hls/live/2016502/de/high/master.m3u8" },
    { country: "Deutschland", name: "tagesschau24", url: "https://tagesschau.akamaized.net/hls/live/2020115/tagesschau/tagesschau_1/master.m3u8" },
    { country: "Deutschland", name: "KiKA", url: "https://kikahls.akamaized.net/hls/live/2022690/livetvkika_ww/master.m3u8" },
    { country: "Deutschland", name: "ONE", url: "https://mcdn-one.ard.de/ardone/hls/master.m3u8" },
    { country: "Deutschland", name: "ZDFneo", url: "https://zdf-hls-16.akamaized.net/hls/live/2016499/de/high/master.m3u8" },
    { country: "Deutschland", name: "ZDFinfo", url: "https://zdf-hls-17.akamaized.net/hls/live/2016500/de/high/master.m3u8" },
    { country: "Deutschland", name: "ARD-alpha", url: "https://mcdn.br.de/br/fs/ard_alpha/hls/de/master.m3u8" },
    { country: "Deutschland", name: "BR Fernsehen", url: "https://mcdn.br.de/br/fs/bfs_sued/hls/de/master.m3u8" },
    { country: "Deutschland", name: "NDR Fernsehen", url: "https://mcdn.ndr.de/ndr/hls/ndr_fs/ndr_hh/master.m3u8" },
    { country: "Deutschland", name: "WDR Fernsehen", url: "https://wdr-live.ard-mcdn.de/wdr/live/hls/de/master.m3u8" },
    { country: "Deutschland", name: "hr-fernsehen", url: "https://hrhls.akamaized.net/hls/live/2024525/hrhls/index.m3u8" },
    { country: "Deutschland", name: "DW English", url: "https://dwamdstream102.akamaized.net/hls/live/2015525/dwstream102/master.m3u8" },
    { country: "Deutschland", name: "DW Deutsch+", url: "https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/master.m3u8" },
    { country: "Österreich", name: "ORF III", url: "https://orf3-247.mdn.ors.at/orf/orf3/qxa-247/manifest.m3u8" },
    { country: "Frankreich", name: "France 24", url: "https://live.france24.com/hls/live/2037179/F24_FR_HI_HLS/master_5000.m3u8" },
    { country: "Frankreich", name: "France 24 English", url: "https://live.france24.com/hls/live/2037218/F24_EN_HI_HLS/master_5000.m3u8" },
    { country: "Frankreich", name: "TV5Monde Europe", url: "https://ott.tv5monde.com/Content/HLS/Live/channel(europe)/variant.m3u8" },
    { country: "Spanien", name: "La 1", url: "https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8" },
    { country: "Spanien", name: "Canal 24 Horas", url: "https://rtvelivestream.rtve.es/rtvesec/24h/24h_main_dvr.m3u8" },
    { country: "Spanien", name: "Teledeporte", url: "https://rtvelivestream.rtve.es/rtvesec/tdp/tdp_main.m3u8" },
    { country: "Italien", name: "Rai 3 TGR Südtirol", url: "https://tgrbolzano-live.akamaized.net/hls/live/2025560/tgrbolzano/tgrbolzano/playlist.m3u8" },
    { country: "Rumänien", name: "TVR 1", url: "https://tvr-1.lg.mncdn.com/tvr1/smil:tvr1.smil/playlist.m3u8" },
    { country: "Rumänien", name: "TVR Info", url: "https://tvr-info.lg.mncdn.com/tvrinfo/smil:tvrinfo.smil/playlist.m3u8" },
    { country: "Griechenland", name: "ERT News", url: "https://ert-ucdn.broadpeak-aas.com/bpk-tv/ERTNews/default/index.m3u8" },
    { country: "Kroatien", name: "HRT 1", url: "https://bpcdnmanprod.nexttv.ht.hr/bpk-tv/HRT1/default/index.m3u8" },
    { country: "Dänemark", name: "DR1", url: "https://drlivedr1hls.akamaized.net/hls/live/2113625/drlivedr1/master.m3u8" },
    { country: "Finnland", name: "YLE TV1", url: "https://yletvworld.akamaized.net/hls/live/622540/yletv1w/index.m3u8" },
    { country: "Finnland", name: "YLE TV2", url: "https://yletvworld.akamaized.net/hls/live/622541/yletv2w/index.m3u8" },
    { country: "Türkei", name: "TRT 1", url: "https://tv-trt1.medya.trt.com.tr/master.m3u8" },
    { country: "Türkei", name: "TRT Haber", url: "https://tv-trthaber.medya.trt.com.tr/master.m3u8" },
    { country: "Türkei", name: "TRT World", url: "https://tv-trtworld.medya.trt.com.tr/master.m3u8" },
    { country: "Türkei", name: "TRT Müzik", url: "https://tv-trtmuzik.medya.trt.com.tr/master.m3u8" },
    { country: "Vereinigtes Königreich", name: "S4C", url: "https://v2.uk.live.s4c-cdn.co.uk/out/v1/S4C/UK_TX/uk_live/uk-tx-hls.m3u8" },
    { country: "Vereinigte Staaten", name: "PBS Kids", url: "https://livestream.pbskids.org/out/v1/14507d931bbe48a69287e4850e53443c/est.m3u8" },
    { country: "Vereinigte Staaten", name: "PBS World", url: "https://world.lls.pbs.org/index.m3u8" },
    { country: "Vereinigte Staaten", name: "Bloomberg TV", url: "https://bloomberg.com/media-manifest/streams/us.m3u8" },
    { country: "Brasilien", name: "TV Brasil", url: "https://tvbrasil-stream.ebc.com.br/index.m3u8" },
    { country: "Brasilien", name: "Canal Gov", url: "https://canalgov-stream.ebc.com.br/index.m3u8" },
    { country: "Mexiko", name: "Canal Once", url: "https://vivo.canaloncelive.tv/securepkgr3/oncemexico/playlist.m3u8" },
    { country: "Japan", name: "NHK World-Japan", url: "https://media-tyo.hls.nhkworld.jp/hls/w/live/master.m3u8" },
    { country: "China", name: "CGTN English", url: "https://english-livebkali.cgtn.com/live/encgtn.m3u8" },
    { country: "Südkorea", name: "Arirang TV", url: "https://amdlive-ch01-ctnd-com.akamaized.net/arirang_1ch/smil:arirang_1ch.smil/playlist.m3u8" },
    { country: "Singapur", name: "CNA", url: "https://d2e1asnsl7br7b.cloudfront.net/7782e205e72f43aeb4a48ec97f66ebbe/index.m3u8" },
    { country: "Australien", name: "ABC News", url: "https://abc-news-dmd-streams-1.akamaized.net/out/v1/701126012d044971b3fa89406a440133/index.m3u8" },
    { country: "Südafrika", name: "SABC News", url: "https://sabconetanw.cdn.mangomolo.com/news/smil:news.stream.smil/master.m3u8" },
    { country: "Katar", name: "Al Jazeera English", url: "https://live-hls-apps-aje-fa.getaj.net/AJE/index.m3u8" },
    { country: "Katar", name: "Al Jazeera Arabic", url: "https://live-hls-web-aja.getaj.net/AJA/index.m3u8" },
    { country: "Israel", name: "i24NEWS English", url: "https://i24newsenglish-cdn.encoders.immergo.tv/master.m3u8" },
    { country: "Vereinigte Arabische Emirate", name: "Sky News Arabia", url: "https://live-stream.skynewsarabia.com/c-horizontal-channel/horizontal-stream/index.m3u8" },
    { country: "Europa (international)", name: "Euronews Deutsch", url: "https://cdn-euronews.akamaized.net/live/eds/euronews-de/25027/index.m3u8" },
    { country: "Europa (international)", name: "Euronews English", url: "https://cdn-euronews.akamaized.net/live/eds/euronews-en/25002/index.m3u8" },
    { country: "Vereinigtes Königreich", name: "GB News", url: "https://live-gbnews.simplestreamcdn.com/live5/gbnews/bitrate1.isml/manifest.m3u8" },
    { country: "Italien", name: "Rai Südtirol", url: "https://wzstreaming.rai.it/TVlive/smil:liveStream.smil/index.m3u8" },
    { country: "Spanien", name: "3Cat Info", url: "https://directes-tv-int.3catdirectes.cat/live-origin/canal324-hls/master.m3u8" },
    { country: "Portugal", name: "ARTV", url: "https://playout172.livextend.cloud/liveiframe/_definst_/liveartvabr/playlist.m3u8" },
    { country: "Kanada", name: "Savoir Media", url: "https://hls.savoir.media/live/stream.m3u8" },
    { country: "Brasilien", name: "TV Câmara", url: "https://stream3.camara.gov.br/tv1/manifest.m3u8" },
    { country: "Indien", name: "Sansad TV", url: "https://playhls.media.nic.in/hls/live/lstv/lstv.m3u8" },
    { country: "Indien", name: "Aaj Tak", url: "https://feeds.intoday.in/aajtak/api/aajtakhd/master.m3u8" },
    { country: "Indonesien", name: "TVRI World", url: "https://ott-balancer.tvri.go.id/live/eds/TVRIWorld/hls/TVRIWorld.m3u8" },
    { country: "Indonesien", name: "Metro TV", url: "https://edge.medcom.id/live-edge/smil:metro.smil/playlist.m3u8" },
    { country: "Australien", name: "Sky News Australia", url: "https://skynewsau-live.akamaized.net/hls/live/2002689/skynewsau-extra1/master.m3u8" },
    { country: "Neuseeland", name: "Parliament TV", url: "https://ptvlive.kordia.net.nz/out/v1/daf20b9a9ec5449dadd734e50ce52b74/index.m3u8" },
    { country: "Südafrika", name: "Cape Town TV", url: "https://cdn.freevisiontv.co.za/sttv/smil:ctv.stream.smil/playlist.m3u8" },
    { country: "Südafrika", name: "Soweto TV", url: "https://cdn.freevisiontv.co.za/sttv/smil:soweto.stream.smil/playlist.m3u8" },
    { country: "Schweiz", name: "TeleTicino", url: "https://vstream-cdn.ch/hls/teleticino.m3u8" },
    { country: "Finnland", name: "Onni TV", url: "https://onnitv.digitacdn.net/live/ott/onnitv/playlist.m3u8" },
    { country: "Polen", name: "Polsat News", url: "https://cdn-s-lb2.pluscdn.pl/lv/1517830/349/hls/f03a76f3/masterlist.m3u8" },
    { country: "Polen", name: "TV Puls", url: "https://edge01.cdn.emitel.pl/bpk-tv/Puls_HD/hbbtv-hls/index.m3u8" },
    { country: "Niederlande", name: "RTV Drenthe", url: "https://cdn.rtvdrenthe.nl/live/rtvdrenthe/tv/index.m3u8" },
    { country: "Niederlande", name: "Tweede Kamer", url: "https://livestreaming.b67buv2.tweedekamer.nl/live/plenairezaal/index.m3u8?hd=1&keyframes=1" },
    { country: "Schweden", name: "Expressen TV", url: "https://cdn0-03837-liveedge0.dna.ip-only.net/03837-liveedge0/smil:03837-tx2/playlist.m3u8" },
    { country: "Norwegen", name: "TV Østfold", url: "https://streamnorge.com:8088/hls/tvo.m3u8" }
];

function demoSlug(s) {
    return String(s).toLowerCase()
        .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
        .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/* Laender in der Reihenfolge, in der sie in DEMO_CHANNELS stehen. */
function demoCountries() {
    var out = [], seen = {};
    DEMO_CHANNELS.forEach(function (c) {
        var k = demoSlug(c.country);
        if (seen[k]) return;
        seen[k] = true;
        out.push({ category_id: "demo-" + k, category_name: c.country });
    });
    return out;
}

/* Demo-Kanaele in die Form der Xtream-Streams bringen, damit Liste,
   Fokus, Vorschau und Wiedergabe unveraendert funktionieren. */
function demoStreams() {
    var nummer = {};
    return DEMO_CHANNELS.map(function (c, i) {
        var k = demoSlug(c.country);
        nummer[k] = (nummer[k] || 0) + 1;
        return {
            name: c.name,
            stream_id: "demo" + i,
            num: nummer[k],
            stream_icon: "",
            category_id: "demo-" + k,
            categoryName: c.country,
            __demoUrl: c.url,
            __pi: 0
        };
    });
}

/* Demo ohne Line starten: keine Pairing-Anfrage, keine Credentials. */
function startDemo() {
    if (!quelleStreams()) return;   /* freie Streams abgeschaltet */
    state.demo = true;
    state.providers = [];
    state.categories = demoCountries();
    state.selectedLiveCat = null;
    state.channels = demoStreams();
    state.liveQuery = "";
    state.demoEpgCat = null;
    show("view-home");
    renderLiveCategories();
    renderLiveChannels();
    setPairMsg("");
    if (typeof jfVodLaden === "function" && jfToken()) jfVodLaden();
    if (typeof camServerLaden === "function") camServerLaden().then(function () { tabsAnpassen(); });
    if (typeof tabsAnpassen === "function") tabsAnpassen();
    loadDemoEpg();
}

/* ---------------------------------------------------------------
 *  Demo-EPG: freie XMLTV-Quelle wie in der Fire-TV-Version
 *  (epg.pw, ein XML pro Land). Wird nur fuer das gewaehlte Land
 *  geladen, damit nicht 15 x 11 MB durch die Leitung gehen.
 * --------------------------------------------------------------- */
var DEMO_EPG_CC = {
    /* epg.pw liefert genau diese Laender (22.11.2026 geprueft, CORS offen).
       AT/CH laufen ueber die DE-Datei: dort stehen ORF und SRF mit drin. */
    "Deutschland": "DE", "Österreich": "DE", "Schweiz": "DE",
    "Vereinigtes Königreich": "GB", "Irland": "GB",
    "Frankreich": "FR", "Russland": "RU",
    "Vereinigte Staaten": "US", "Kanada": "CA", "Brasilien": "BR",
    "Japan": "JP", "China": "CN", "Hongkong": "HK", "Taiwan": "TW",
    "Indien": "IN", "Singapur": "SG", "Malaysia": "MY", "Indonesien": "ID",
    "Vietnam": "VN", "Philippinen": "PH",
    "Australien": "AU", "Neuseeland": "NZ", "Südafrika": "ZA"
};
/* Land der aktuell gewaehlten Kategorie (bzw. erstes Land). */
function demoLand() {
    var cat = String(state.selectedLiveCat || "");
    if (cat.indexOf("demo-") === 0) {
        var k = cat.slice(5);
        for (var i = 0; i < DEMO_CHANNELS.length; i++) {
            if (demoSlug(DEMO_CHANNELS[i].country) === k) return DEMO_CHANNELS[i].country;
        }
    }
    return DEMO_CHANNELS.length ? DEMO_CHANNELS[0].country : null;
}

function loadDemoEpg() {
    if (!state.demo) return Promise.resolve();
    var land = demoLand();
    if (!land) return Promise.resolve();
    if (state.demoEpgCat === (state.selectedLiveCat || "") && state.xmltv && state.xmltv.ready &&
        state.xmltv.geladenUm && (Date.now() - state.xmltv.geladenUm) < 6 * 3600 * 1000) {
        return Promise.resolve();
    }
    state.demoEpgCat = state.selectedLiveCat || "";
    var cc = DEMO_EPG_CC[land];
    if (!cc) return Promise.resolve();   /* fuer dieses Land gibt es (noch) keine Quelle */
    var url = "https://epg.pw/xmltv/epg_" + cc + ".xml";
    if (state.demoEpgBusy) return Promise.resolve();
    state.demoEpgBusy = true;
    return loadXmltvUrl(url).then(function () {
        state.demoEpgBusy = false;
        if (state.demo) renderLiveChannels();
    }).catch(function () {
        state.demoEpgBusy = false;
    });
}

var state = {
    playerId: null,
    pairingPw: null,
    token: null,
    providers: [],          // {server_url, username, password, label}
    categories: [],         // Live-TV Kategorien
    channels: [],           // Live-TV Kanäle
    selectedLiveCat: null,

    vodCategories: [], vodMovies: [], vodLoading: false, seriesLoading: false,
    seriesCategories: [], seriesShows: [],

    selectedMovieCat: null,
    selectedSeriesCat: null,

    xmltv: null,            // {byId: {}, byName: {}, ready:false}
    epgShortCache: {},      // streamId -> [{title,start,end}]

    favorites: {},          // pro Profil
    liveQuery: "",          // Suchtext in der Senderliste
    resume: {},             // key -> position ms
    recent: [],             // zuletzt gesehen (streamIds)
    activeProfile: "default",

    currentView: "pairing",
    hls: null,
    currentPlayback: null,  // {url, title, kind, channelId}
    osdTimer: null,

    /* v1.2.0 */
    wd: { active: false, timer: null, lastPos: -1, stillMs: 0, startedAt: 0, reconnects: 0 },
    queue: [],              // Folgen-Schlange ("Staffel abspielen")
    queueIdx: -1,
    creditsShown: false,    // Abspann-Hinweis schon gezeigt?

    /* v1.3.0 */
    visibleChans: [],       // Senderliste: gefilterte Daten (Renderquelle)
    chansIdx: {},           // stream_id(String) -> Index in visibleChans
    visibleMovies: [],      // Filme: gefilterte Daten
    visibleSeries: [],      // Serien: gefilterte Daten
    memguard: { timer: null, bereinigungen: 0, stufe: "" },

    /* v1.5.0 */
    watch: {},                  // Merkenliste: key -> Merkposten (pro Profil)
    pv: { timer: null, tick: null, sid: null, fails: 0 },   // Vorschaufenster
    osdTicker: null,
    gScope: "live",             // Gruppen-Verwaltung: active Zeile
    grpMarks: {},               // category_id(String) -> markiert
    trailerFrom: "view-movie-detail",
    camWall: false,             // Kamera-Wand offen? (v1.5.52)
};

/* =====================================================================
 *  Persistenz (localStorage, pro Profil für Nutzerdaten)
 * ===================================================================== */

function lsGet(key, def) {
    try { var v = localStorage.getItem(key); return v === null ? def : JSON.parse(v); }
    catch (e) { return def; }
}
function lsSet(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
}
function lsDel(key) { try { localStorage.removeItem(key); } catch (e) {} }

/* 1.5.202: Fortsetzen robuster. Die Position hing an EINEM grossen
   localStorage-Objekt (resume__<profil>): schlaegt ein Schreibvorgang fehl
   (Quota / zu grosses Objekt), ist der Film beim naechsten Start still "von
   vorne". Zusaetzlich wird der zuletzt gesehene Titel als kleiner
   Einzeleintrag gesichert (resume_last__<profil>); die grosse Liste wird auf
   300 Eintraege begrenzt. */
function resumeSetzen(key, ms, titel) {
    if (!key || !(ms > 0)) return;
    state.resume[key] = ms;
    var keys = [], k;
    for (k in state.resume) if (state.resume.hasOwnProperty(k)) keys.push(k);
    if (keys.length > 300) {
        for (var i = 0; i < keys.length - 300; i++) delete state.resume[keys[i]];
    }
    lsSet(profileScope("resume"), state.resume);
    lsSet(profileScope("resume_last"), { k: key, ms: ms, n: titel || "", t: Date.now() });
    if (typeof tel1 === "function") tel1("RESUME-SET " + key + "=" + ms);
}

function resumeHolen(key) {
    var ms = (state.resume && state.resume[key]) || 0;
    if (!ms) {
        var last = lsGet(profileScope("resume_last"), null);
        if (last && last.k === key && last.ms > 0) ms = last.ms;
    }
    if (typeof tel1 === "function") tel1("RESUME-GET " + key + "=" + ms);
    return ms;
}

function profileScope(base) { return base + "__" + state.activeProfile; }

function loadProfileState() {
    state.favorites = lsGet(profileScope("fav"), {});
    state.watch = lsGet(profileScope("watch"), {});
    state.resume = lsGet(profileScope("resume"), {});
    state.recent = lsGet(profileScope("recent"), []);
}

/* =====================================================================
 *  Identität: stabile Player-ID (js/identity.js, PLAYER-IDENTITY.md)
 *  - vorhandene localStorage-ID bleibt unangetastet
 *  - sonst: Spiegel → Ableitung aus nduid+Modell → Zufall
 *  - EINMAL pro App-Start: Guard stellt sicher, dass parallele Aufrufe
 *    sich dasselbe Promise teilen (die Plattform-APIs sind asynchron —
 *    ohne Guard könnten zwei Initialisierungen zwei IDs erzeugen)
 * ===================================================================== */

var identityPromise = null;

function ensureIdentity() {
    if (!identityPromise) {
        identityPromise = SmartysIdentity.resolveIdentity({
            get: function (k) { return localStorage.getItem(k); },
            set: function (k, v) { localStorage.setItem(k, v); }
        }).then(function (res) {
            state.playerId = res.playerId;
            state.pairingPw = res.pairingPw;
            /* Startmeldung: macht die Identitaet jedes Geraets von aussen
             * pruefbar (ID, Quelle, Seed) — ohne am TV ablesen zu muessen. */
            try {
                if (window.SmartysIdentity && SmartysIdentity.deviceSeed) {
                    SmartysIdentity.deviceSeed().then(function (seed) {
                        try {
                            var q = "?app=" + encodeURIComponent(APP_VERSION) +
                                    "&id=" + encodeURIComponent(res.playerId || "") +
                                    "&src=" + encodeURIComponent(res.source || "?") +
                                    "&seed=" + encodeURIComponent(seed || "");
                            fetch("https://player.smartys.tech/probe" + q, { mode: "no-cors" }).catch(function () {});
                        } catch (e4) { }
                    });
                }
            } catch (e3) { }
        });
    }
    return identityPromise;
}

/* =====================================================================
 *  HTTP
 * ===================================================================== */

function http(method, url, opts) {
    return new Promise(function (resolve, reject) {
        var xhr = new XMLHttpRequest();
        xhr.open(method, url, true);
        xhr.timeout = (opts && opts.timeout) || 15000;
        if (opts && opts.headers) for (var k in opts.headers) xhr.setRequestHeader(k, opts.headers[k]);
        xhr.onload = function () { resolve(xhr); };
        xhr.onerror = function () { reject(new Error("Netzwerkfehler")); };
        xhr.ontimeout = function () { reject(new Error("Timeout")); };
        xhr.send(opts ? opts.body : undefined);
    });
}
function httpPostForm(url, params) {
    var body = Object.keys(params).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]); }).join("&");
    return http("POST", url, { headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body });
}
function httpGetJson(url, headers, timeout) {
    return http("GET", url, { headers: headers, timeout: timeout || 15000 }).then(function (xhr) {
        if (xhr.status !== 200) throw new Error("HTTP " + xhr.status);
        return JSON.parse(xhr.responseText);
    });
}

/* =====================================================================
 *  SecCrypto (WebCrypto) — Panel verschlüsselte M3U-Zeilen
 *  Vertrag = Android SecCrypto.kt + iptv-backend/app/crypto.py (bindend):
 *  - Key:  PBKDF2WithHmacSHA256, 256 Bit, Salt = b64("salt"),
 *          Iterationen aus der API-Antwort (Standard 310.000)
 *  - Ciph: AES-256-GCM, Token = b64(nonce[12] || ct+tag)
 *  - AAD:  "smartys-iptv-sec:" + PlayerID  (bindet an diesen Player)
 *  - Defekt/falsches Passwort → leerer String, NIE crashen
 * ===================================================================== */

var SEC_AAD_PREFIX = "smartys-iptv-sec:";
var SEC_WEB_CRYPTO = !!(window.crypto && crypto.subtle);

function secB64ToBytes(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}
function secDeriveKey(password, saltB64, iterations) {
    if (!SEC_WEB_CRYPTO) return Promise.reject(new Error("WebCrypto nicht verfügbar"));
    // FIX v1.1.2: importKey liefert EIN PROMISE — muss gekettet werden,
    // sonst erhält deriveKey ein Promise statt CryptoKey und jeder
    // Unlock-Versuch schlägt fehl ("Passwort falsch", Passwort korrekt).
    return crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"])
        .then(function (baseKey) {
            return crypto.subtle.deriveKey(
                { name: "PBKDF2", salt: secB64ToBytes(saltB64), iterations: iterations, hash: "SHA-256" },
                baseKey, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
        });
    }
function secDecryptField(key, tokenB64, playerId) {
    if (!tokenB64) return Promise.resolve("");
    var raw;
    try { raw = secB64ToBytes(tokenB64); } catch (e) { return Promise.resolve(""); }
    if (raw.length <= 12) return Promise.resolve("");
    return crypto.subtle.decrypt(
        { name: "AES-GCM", iv: raw.slice(0, 12), additionalData: new TextEncoder().encode(SEC_AAD_PREFIX + playerId) },
        key, raw.slice(12)
    ).then(function (buf) { return new TextDecoder().decode(buf); })
     .catch(function () { return ""; });
}

/* =====================================================================
 *  Backend (panel.smartys.tech): Pairing, Provider, TMDB
 * ===================================================================== */

function pair() {
    return httpPostForm(PANEL + "/api/v1/pair", { mac: state.playerId, password: state.pairingPw })
        .then(function (xhr) {
            if (xhr.status !== 200) throw new Error("Pairing fehlgeschlagen (HTTP " + xhr.status + ")");
            state.token = JSON.parse(xhr.responseText).token;
            return state.token;
        });
}
function fetchProviders() {
    return httpGetJson(PANEL + "/api/v1/providers", { "Authorization": "Bearer " + state.token })
        .then(function (body) {
            // Panel kann die M3U-Zeilen verschlüsselt liefern (Sicherheits-Passwort).
            if (body && body.encrypted) {
                var sec = {
                    salt: body.salt || "",
                    iterations: body.iterations || 310000,
                    providers: (body.providers || [])
                        .filter(function (p) { return p && p.cipher_server_url && p.cipher_username && p.cipher_password; })
                        .map(function (p) {
                            return { label: p.label || "", cipherServerUrl: p.cipher_server_url, cipherUsername: p.cipher_username, cipherPassword: p.cipher_password };
                        })
                };
                if (sec.providers.length === 0) throw new Error("EMPTY");
                state.pendingSec = sec;
                throw new Error("SEC"); // sentinel: Unlock-View anzeigen
            }
            state.providers = (body.providers || []).filter(function (p) { return p.active; });
            if (state.providers.length === 0) throw new Error("EMPTY");
            return state.providers;
        });
}

/* Sicherheits-Passwort: verschlüsselte Zeile entschlüsseln (wie Android
 * MainViewModel.unlockLine — Plaintext danach lokal persistieren, damit
 * der nächste Start ohne Passwort möglich ist). */
function unlockLine(password) {
    var sec = state.pendingSec;
    if (!sec || !sec.salt) return Promise.resolve(false);
    return secDeriveKey(password, sec.salt, sec.iterations).then(function (key) {
        var jobs = sec.providers.map(function (p) {
            return secDecryptField(key, p.cipherServerUrl, state.playerId)
                .then(function (url) {
                    return secDecryptField(key, p.cipherUsername, state.playerId).then(function (user) {
                        return secDecryptField(key, p.cipherPassword, state.playerId).then(function (pass) {
                            return { server_url: url, username: user, password: pass, label: p.label };
                        });
                    });
                });
        });
        return Promise.all(jobs);
    }).then(function (provs) {
        provs = (provs || []).filter(function (p) { return p.server_url && p.username && p.password; });
        if (provs.length === 0) return false;
        state.providers = provs;
        state.pendingSec = null;
        try { localStorage.setItem("providers_json", JSON.stringify(provs)); } catch (e) {}
        return true;
    }).catch(function () { return false; });
}

function showUnlock() {
    var msg = document.getElementById("unlock-msg");
    msg.textContent = "Sicherheits-Passwort eingeben — OK auf dem Feld öffnet die Tastatur.";
    msg.className = "msg";
    var inp = document.getElementById("unlock-input");
    inp.value = "";
    show("view-unlock");
    /* Tizen: NICHT direkt ins Feld fokussieren - die Bildschirmtastatur
       schluckt sonst alle Pfeiltasten. Stattdessen die Box fokussieren:
       OK darauf oeffnet das Feld samt Tastatur (platform-shim), und der
       Fokus bleibt mit den Pfeiltasten bedienbar. */
    var box = null;
    try { box = document.querySelector("#view-unlock .unlock-box"); } catch (e0) { box = null; }
    if (box) {
        if (!box.hasAttribute("tabindex")) box.setAttribute("tabindex", "0");
        try { box.focus(); } catch (e1) { }
    } else {
        try { document.getElementById("btn-unlock").focus(); } catch (e2) { }
    }
}

function doUnlock() {
    // Entschlüsselung bindet an die Player-ID (AAD) — erst warten, bis sie feststeht
    ensureIdentity().then(_doUnlock);
}

function _doUnlock() {
    var pw = document.getElementById("unlock-input").value;
    if (!pw) return;
    document.getElementById("unlock-msg").textContent = "Entschlüssele…";
    show("view-loading");
    unlockLine(pw).then(function (ok) {
        if (ok) {
            lsSet("providers_json", state.providers);
            if (state.token) lsSet("token", state.token);
            loadAll().then(function () { show("view-home"); });
        } else {
            showUnlock();
            var m = document.getElementById("unlock-msg");
            m.textContent = "❌ Passwort falsch — die Zeile bleibt verschlüsselt.";
            m.className = "msg error";
        }
    }).catch(function (e) {
        showUnlock();
        var m2 = document.getElementById("unlock-msg");
        m2.textContent = "Fehler: " + (e && e.message ? e.message : e);
        m2.className = "msg error";
    });
}
function fetchTmdbMovie(tmdbId) {
    return httpGetJson(PANEL + "/api/v1/tmdb/movie/" + encodeURIComponent(tmdbId)).catch(function () { return null; });
}

/* =====================================================================
 *  Xtream API
 * ===================================================================== */

/* Welche Leitung ist aktiv? Nur diese wird geladen. Umgeschaltet wird in
   den Einstellungen; erst dann wird die andere Leitung nachgeladen. */
function activeLineIdx() {
    var list = state.providers || [];
    var i = parseInt(lsGet("active_line", 0), 10);
    if (isNaN(i) || i < 0 || i >= list.length) i = 0;
    return i;
}
function primaryProvider() {
    var list = state.providers || [];
    return list[activeLineIdx()] || list[0];
}

function xtream(provider, action, extra) {
    var url = (provider.server_url || "").replace(/\/+$/, "") + "/player_api.php?username=" +
        encodeURIComponent(provider.username) + "&password=" + encodeURIComponent(provider.password) +
        "&action=" + action;
    if (extra) for (var k in extra) url += "&" + k + "=" + encodeURIComponent(extra[k]);
    /* Tizen: die VOD- und Serienlisten sind 12,7 MB bzw. 8,6 MB gross.
       15 s reichten nie - deshalb kamen Filme/Serien leer an. */
    var lang = /get_vod_streams|get_series$|get_vod_categories|get_series_categories/.test(action);
    return httpGetJson(url, null, lang ? 150000 : 20000);
}

/* Stream-URLs (identisch zu CredStore.kt) */
function providerAt(pi) {
    var list = state.providers || [];
    return list[pi] || list[0];
}
function liveUrl(streamId, pi) {
    var p = providerAt(pi);
    return p.server_url.replace(/\/+$/, "") + "/live/" + encodeURIComponent(p.username) + "/" + encodeURIComponent(p.password) + "/" + streamId + ".m3u8";
}
function jfIstJfId(id) { return String(id || "").indexOf("jf:") === 0; }

/* Wiedergabe-Adresse für Jellyfin: HLS, das der Server bei Bedarf transkodiert. */
function jfVideoUrl(id) {
    var eid = String(id).slice(3);
    var b = jfBase(), tk = jfToken();
    if (!b || !tk) return "";
    return b + "/Videos/" + encodeURIComponent(eid) + "/master.m3u8" +
           "?api_key=" + encodeURIComponent(tk) +
           "&MediaSourceId=" + encodeURIComponent(eid) +
           "&VideoCodec=h264&AudioCodec=aac&TranscodingContainer=ts&SegmentContainer=ts" +
           "&MaxStreamingBitrate=12000000&VideoBitrate=8000000&AudioBitrate=192000&Context=Streaming";
}

function movieUrl(streamId, ext) {
    if (jfIstJfId(streamId)) return jfVideoUrl(streamId);
    var p = primaryProvider();
    return p.server_url.replace(/\/+$/, "") + "/movie/" + encodeURIComponent(p.username) + "/" + encodeURIComponent(p.password) + "/" + streamId + "." + (ext || "mp4");
}
function seriesUrl(episodeId, ext) {
    if (jfIstJfId(episodeId)) return jfVideoUrl(episodeId);
    var p = primaryProvider();
    return p.server_url.replace(/\/+$/, "") + "/series/" + encodeURIComponent(p.username) + "/" + encodeURIComponent(p.password) + "/" + episodeId + "." + (ext || "mp4");
}
function timeshiftUrl(streamId, startEpoch, durationHours) {
    var p = primaryProvider();
    return p.server_url.replace(/\/+$/, "") + "/timeshift/" + encodeURIComponent(p.username) + "/" + encodeURIComponent(p.password) + "/" + durationHours + "/" + startEpoch + "/" + streamId + ".m3u8";
}

/* =====================================================================
 *  View-Wechsel
 * ===================================================================== */

var VIEWS = ["view-pin", "view-profiles", "view-pairing", "view-unlock", "view-loading", "view-home",
             "view-movie-detail", "view-series-detail", "view-settings", "view-player",
             "view-groups", "view-trailer", "view-jellyfin", "view-set-display", "view-set-content", "view-set-cams", "view-set-system"];

function show(id) {
    /* Tizen: generisch ueber alle .view-Elemente. Die feste VIEWS-Liste
       kannte neue Ansichten (z.B. view-jellyfin) nicht - show() versteckte
       dann ALLE Views und der Schirm blieb schwarz. */
    var __alleViews = document.querySelectorAll(".view");
    for (var i = 0; i < __alleViews.length; i++) {
        var el = __alleViews[i];
        if (el.id === id) el.classList.remove("hidden"); else el.classList.add("hidden");
    }
    /* 1.5.214: Die zweite Schleife ueber die feste VIEWS-Liste entfaellt -
       die .view-Schleife deckt alle Ansichten ab, die Liste kostete nur
       19 zusaetzliche DOM-Suchen pro Wechsel. */
    state.currentView = id;
    /* 1.5.214: KEIN zoom-Schreiben pro Ansichtswechsel. __tizenFontAnwenden()
       setzt document.body.style.zoom - das skaliert alle Nachkommen und
       erzwang bei JEDEM Wechsel einen vollstaendigen Relayout des Dokuments.
       Wird nur noch beim Start und beim echten Stufenwechsel aufgerufen. */
    try {
        if (typeof tel1 === "function") tel1("SHOW " + id);
    } catch (eDiag) {}
    /* Vorschaufenster haengt an der Live-Ansicht - ausserhalb schliessen */
    if (id !== "view-home") pvStop();
    /* Hintergrund-Bereinigung kann Listen geleert haben - beim Anzeigen
       der Hauptansicht zuerst dafuer sorgen, dass alles wieder steht. */
    if (id === "view-home") {
        try { homeViewsFrisch(); } catch (e) {}
    }
    /* Beim Wechsel auf eine Liste den Fokus setzen, sonst steht die
       Fernbedienung im Nichts und das erste Steuerkreuz-Ereignis geht
       ins Leere. Kurz verzoegert, weil renderLiveCategories() erst nach
       show() laeuft und die Elemente dann noch nicht existieren. */
    if (id === "view-home") {
        /* 1.5.214: Timer merken und im Callback pruefen, dass die Ansicht
           noch steht - sonst riss er den Fokus aus der naechsten Ansicht. */
        if (state.fokusTimer) clearTimeout(state.fokusTimer);
        state.fokusTimer = setTimeout(function () {
            state.fokusTimer = null;
            if (state.currentView !== "view-home") return;
            if (!document.activeElement || document.activeElement === document.body) {
                try { window.ersterFokus && window.ersterFokus(); } catch (e) {}
            }
        }, 120);
    }
    /* 1.5.6: Einstellungen bekommt beim Öffnen sofort Fokus auf den
       ersten Aktion-Knopf (Öffnen), damit das Steuerkreuz ab dem
       ersten Druck funktioniert und der Nutzer sieht, wo er ist. */
    if (id === "view-settings") {
        if (state.settingsFokusTimer) clearTimeout(state.settingsFokusTimer);
        state.settingsFokusTimer = setTimeout(function () {
            state.settingsFokusTimer = null;
            if (state.currentView !== "view-settings") return;
            var s0 = fokusListe("settings");
            if (!s0.length) return;
            var start = null;
            for (var i = 0; i < s0.length; i++) {
                if (s0[i].closest(".settings-body")) { start = s0[i]; break; }
            }
            fokusSetzen(start || s0[0]);
        }, 140);
    }
    /* 1.5.214: Uebersetzung gehoert in show() (stand vorher AUSSERHALB der
       Funktion und lief damit genau einmal beim Parsen, als state.lang noch
       leer war). i18nApply ist idempotent und billigt sich bei gleicher
       Sprache selbst. */
    try { if (typeof i18nApply === "function" && state.lang) i18nApply(); } catch (e) {}
}

function setPairMsg(text, cls) {
    var el = document.getElementById("pair-msg");
    el.textContent = text;
    el.className = "msg" + (cls ? " " + cls : "");
}

/* =====================================================================
 *  Kindersicherung (PIN, SHA-256)
 * ===================================================================== */

function sha256hex(str) {
    if (window.crypto && crypto.subtle) {
        return crypto.subtle.digest("SHA-256", new TextEncoder().encode(str)).then(function (buf) {
            return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
        });
    }
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return Promise.resolve(("00000000" + (h >>> 0).toString(16)).slice(-8) + str.length);
}
function pinEnabled() { return lsGet("pin_enabled", false); }
function verifyPin(pin, cb) {
    var stored = lsGet("pin_hash", null);
    if (!stored) { cb(false); return; }
    sha256hex(pin).then(function (h) { cb(h === stored); });
}
function setPin(pin, cb) {
    sha256hex(pin).then(function (h) {
        lsSet("pin_hash", h); lsSet("pin_enabled", true); cb(true);
    });
}
function disablePin() { lsDel("pin_hash"); lsSet("pin_enabled", false); }

/* =====================================================================
 *  Profile
 * ===================================================================== */

function getProfiles() { return lsGet("profiles", []); }
function saveProfiles(list) { lsSet("profiles", list); }
function ensureDefaultProfile() {
    var list = getProfiles();
    if (list.length === 0) {
        list = [{ id: "default", name: "Standard", color: "#FFC94D" }];
        saveProfiles(list);
    }
    var active = lsGet("active_profile", null);
    if (!active || !list.some(function (p) { return p.id === active; })) {
        active = list[0].id;
        lsSet("active_profile", active);
    }
    state.activeProfile = active;
    loadProfileState();
    return active;
}

/* =====================================================================
 *  Katalog-Präferenzen (Parität Android CategoryPrefs/ChannelPrefs)
 *  Pro Profil + Scope (live/movies/series) in localStorage.
 * ===================================================================== */

/* =====================================================================
 *  Bildschirmschoner blockieren
 *
 *  webOS startet den Screensaver nach kurzer Inaktivitaet (~2 min auf
 *  OLED) - beim Durchblaettern der Senderliste sieht der Nutzer also
 *  ploetzlich den Bildschirmschoner statt seiner App. Ein Vollbild-Video
 *  haelt ihn fern, eine Liste nicht.
 *
 *  Zwei Ebenen:
 *  1) appinfo.json "screenSaverProperties": {"preferredType": 2} hebt den
 *     Timeout offiziell auf 30 Minuten (und dimmt nur den OSD-Bereich).
 *  2) Der tvpower-Dienst fragt vor dem Start per
 *     registerScreenSaverRequest an; wer mit ack:false antwortet, haelt ihn
 *     ganz auf. WebOSServiceBridge ist auf webOS 6 die einzige Bruecke -
 *     webOS.service.request existiert dort nicht (typeof webOS ===
 *     "undefined"), palmServiceBridge ebenfalls nicht.
 * ===================================================================== */
state.screensaver = { registriert: false, blockiert: 0 };

function screenSaverWaechter() {
    if (typeof WebOSServiceBridge === "undefined") return false;
    try {
        var bridge = new WebOSServiceBridge();
        bridge.onservicecallback = function (msg) {
            var m;
            try { m = JSON.parse(msg); } catch (e) { return; }
            if (!m || m.returnValue !== true || !m.timestamp) return;
            state.screensaver.blockiert++;
            try {
                bridge.call("luna://com.webos.service.tvpower/power/responseScreenSaverRequest",
                    JSON.stringify({
                        clientName: "com.smartys.tech",
                        ack: false,              /* false = nicht starten */
                        timestamp: m.timestamp
                    }));
            } catch (e) {}
        };
        bridge.call("luna://com.webos.service.tvpower/power/registerScreenSaverRequest",
            JSON.stringify({ subscribe: true, clientName: "com.smartys.tech" }));
        state.screensaver.registriert = true;
        return true;
    } catch (e) {
        return false;
    }
}

function catK(scope, key) { return profileScope("cat_" + scope + "_" + key); }
function chK(key) { return profileScope("chl_" + key); }

function makeCatPrefs(scope) {
    var cp = {};
    cp.order = function () { return lsGet(catK(scope, "order"), []); };
    cp.hidden = function () { return lsGet(catK(scope, "hidden"), []); };
    cp.renames = function () { return lsGet(catK(scope, "rename"), {}); };
    /* Sortiermodus wie in der Desktop-App: Nummer ("num", Playlist-Reihenfolge)
       -> A-Z ("name") -> Manuell ("manual", gespeicherte Reihenfolge).
       Default: "manual", sobald eine gespeicherte Reihenfolge existiert,
       sonst "num" - damit aeltere Installationen nicht umspringen. */
    cp.setSortMode = function (m) { lsSet(catK(scope, "sortmodus"), m); };
    cp.sortMode = function () {
        var m = lsGet(catK(scope, "sortmodus"), "");
        if (m) return m;
        return cp.order().length ? "manual" : "num";
    };
    /* Typen normalisieren: category_id kommt als Number aus der Xtream-API,
       data-cat-id liefert einen String. ohne String() findet indexOf nichts
       und das Ausblenden wirkt um eine Aktion versetzt. */
    cp.isHidden = function (catId) { return cp.hidden().map(String).indexOf(String(catId)) >= 0; };
    cp.labelOf = function (cat) {
        var r = cp.renames();
        return (r[cat.category_id] && r[cat.category_id].trim()) ? r[cat.category_id] : (cat.category_name || "Unbenannt");
    };
    cp.hasCustom = function (catId) { return !!(cp.renames()[catId] && cp.renames()[catId].trim()); };
    cp.applyTo = function (cats) {
        var list = (cats || []).filter(function (c) { return !cp.isHidden(c.category_id); });
        var modus = cp.sortMode();
        if (modus === "name") {
            list.sort(function (a, b) { return cp.labelOf(a).localeCompare(cp.labelOf(b), "de"); });
            return list;
        }
        if (modus === "num") return list;
        var ord = cp.order();
        if (!ord.length) return list;
        var inOrd = [];
        for (var i = 0; i < ord.length; i++) {
            for (var j = 0; j < list.length; j++) if (list[j].category_id === ord[i]) { inOrd.push(list[j]); break; }
        }
        var rest = list.filter(function (c) { return ord.indexOf(c.category_id) < 0; });
        return inOrd.concat(rest);
    };
    cp.currentOrder = function (cats) {
        var ids = (cats || []).map(function (c) { return c.category_id; });
        var saved = cp.order().filter(function (id) { return ids.indexOf(id) >= 0; });
        return saved.concat(ids.filter(function (id) { return saved.indexOf(id) < 0; }));
    };
    cp.saveOrder = function (ids) { lsSet(catK(scope, "order"), ids); };
    cp.listSorted = function (cats, asc) {
        cp.setSortMode("name");
        /* Reihenfolge-Daten bleiben unangetastet: Ruecksprung auf
           "Manuell" zeigt sie unverzogen weiter an. */
    };
    /* Manuelles Verschieben schaltet auf Modus "manual" um (Desktop-Praezedenz) */
    cp.moveUp = function (catId, cats) {
        var list = cp.currentOrder(cats).slice();
        var i = list.indexOf(catId);
        if (i > 0) { list.splice(i, 1); list.splice(i - 1, 0, catId); cp.saveOrder(list); cp.setSortMode("manual"); }
    };
    cp.moveDown = function (catId, cats) {
        var list = cp.currentOrder(cats).slice();
        var i = list.indexOf(catId);
        if (i >= 0 && i < list.length - 1) { list.splice(i, 1); list.splice(i + 1, 0, catId); cp.saveOrder(list); cp.setSortMode("manual"); }
    };
    cp.setLabel = function (catId, label) {
        var r = cp.renames();
        if (label && label.trim()) r[catId] = label.trim();
        else delete r[catId];
        lsSet(catK(scope, "rename"), r);
    };
    cp.hideMany = function (ids) {
        var h = cp.hidden();
        (ids || []).forEach(function (id) { if (h.indexOf(id) < 0) h.push(id); });
        lsSet(catK(scope, "hidden"), h);
    };
    cp.setHidden = function (catId, aus) {
        var h = cp.hidden().map(String);
        var id = String(catId);
        var i = h.indexOf(id);
        if (aus && i < 0) h.push(id);
        else if (!aus && i >= 0) h.splice(i, 1);
        lsSet(catK(scope, "hidden"), h);
    };
    cp.toggle = function (catId) { cp.setHidden(catId, !cp.isHidden(catId)); };
    cp.allHidden = function (cats) {
        return (cats || []).length > 0 && (cats || []).every(function (c) { return cp.isHidden(c.category_id); });
    };
    /* Bei ueber 100 Kategorien ist schrittweises Verschieben unbrauchbar -
       damit springt eine Gruppe direkt an den Anfang oder ans Ende. */
    cp.moveTop = function (catId, cats) {
        var id = String(catId);
        var list = cp.currentOrder(cats).filter(function (x) { return String(x) !== id; });
        list.unshift(id);
        cp.saveOrder(list);
    };
    cp.moveBottom = function (catId, cats) {
        var id = String(catId);
        var list = cp.currentOrder(cats).filter(function (x) { return String(x) !== id; });
        list.push(id);
        cp.saveOrder(list);
    };
    cp.setAllHidden = function (cats, aus) {
        lsSet(catK(scope, "hidden"), aus ? (cats || []).map(function (c) { return c.category_id; }) : []);
    };
    cp.unhideAll = function () { lsSet(catK(scope, "hidden"), []); };
    cp.resetAll = function () {
        lsDel(catK(scope, "order"));
        lsDel(catK(scope, "hidden"));
        lsDel(catK(scope, "rename"));
    };
    return cp;
}

function makeChanPrefs() {
    var cp = {};
    cp.hidden = function () { return lsGet(chK("hidden"), []); };
    cp.isHidden = function (id) { return cp.hidden().indexOf(id) >= 0; };
    cp.locked = function () { return lsGet(chK("locked"), []); };
    cp.isLocked = function (id) { return cp.locked().indexOf(id) >= 0; };
    cp.sortMode = function () { return lsGet(chK("sort"), "num"); };
    cp.setSortMode = function (m) { lsSet(chK("sort"), m); lsDel(chK("order")); };
    cp.orderIds = function () { return lsGet(chK("order"), []); };
    cp.apply = function (channels) {
        var list = (channels || []).slice();
        if (cp.sortMode() === "name") list.sort(function (a, b) { return (a.name || "").localeCompare(b.name || "", "de"); });
        var order = cp.orderIds();
        if (order.length > 0) {
            var map = {};
            list.forEach(function (c) { map[c.stream_id] = c; });
            var inOrder = order.map(function (id) { return map[id]; }).filter(function (c) { return c; });
            var seen = {};
            inOrder.forEach(function (c) { seen[c.stream_id] = true; });
            var rest = list.filter(function (c) { return !seen[c.stream_id]; });
            list = inOrder.concat(rest);
        }
        return list;
    };
    cp.currentOrder = function (channels) {
        var ids = (channels || []).map(function (c) { return c.stream_id; });
        var saved = cp.orderIds().filter(function (id) { return ids.indexOf(id) >= 0; });
        return saved.concat(ids.filter(function (id) { return saved.indexOf(id) < 0; }));
    };
    cp.saveOrder = function (ids) { lsSet(chK("order"), ids); };
    cp.moveUp = function (chId, channels) {
        var list = cp.currentOrder(channels).slice();
        var i = list.indexOf(chId);
        if (i > 0) { list.splice(i, 1); list.splice(i - 1, 0, chId); cp.saveOrder(list); }
    };
    cp.moveDown = function (chId, channels) {
        var list = cp.currentOrder(channels).slice();
        var i = list.indexOf(chId);
        if (i >= 0 && i < list.length - 1) { list.splice(i, 1); list.splice(i + 1, 0, chId); cp.saveOrder(list); }
    };
    cp.hideMany = function (ids) {
        var h = cp.hidden();
        (ids || []).forEach(function (id) { if (h.indexOf(id) < 0) h.push(id); });
        lsSet(chK("hidden"), h);
    };
    cp.unhideAll = function () { lsSet(chK("hidden"), []); };
    cp.setLocked = function (chId, on) {
        var l = cp.locked();
        var i = l.indexOf(chId);
        if (on && i < 0) l.push(chId);
        if (!on && i >= 0) l.splice(i, 1);
        lsSet(chK("locked"), l);
    };
    cp.resetAll = function () {
        lsDel(chK("hidden"));
        lsDel(chK("locked"));
        lsDel(chK("order"));
        lsDel(chK("sort"));
    };
    return cp;
}

/* =====================================================================
 *  Filme/Serien: Sortierung der LISTE (nicht der Kategorien)
 *
 *  Live-TV sortiert seine Sender ueber makeChanPrefs().apply() nach
 *  Nummer / A-Z / manueller Reihenfolge. Filme und Serien hatten bis
 *  1.5.59 ueberhaupt keine Listen-Sortierung: der Katalog lief immer in
 *  Anbieter-Reihenfolge, die Knoepfe der Gruppen-Verwaltung sortierten
 *  nur die Kategorie-Leiste. Ergebnis: 36.000 Filme ohne A-Z.
 *
 *  Cache: 36.467 localeCompare-Aufrufe pro Render waeren auf dem TV
 *  unbezahlbar (jeder Suchtastendruck rendert neu). Das sortierte Array
 *  haengt deshalb am Quell-Array und wird nur bei Modus-/Laengenaenderung
 *  neu gebaut.
 * ===================================================================== */
function vodSortMode(scope) { return lsGet(profileScope("vodsort_" + scope), "num"); }
function vodSetSortMode(scope, m) {
    lsSet(profileScope("vodsort_" + scope), m);
    state.vodSorted = state.vodSorted || {};
    state.vodSorted[scope] = null;
}
/* Ein Collator statt 36.000 localeCompare-Aufrufe: auf dem TV kostet das
   gut den Faktor 3. numeric -> "Film 2" vor "Film 10", sensitivity:base ->
   Gross/Klein egal, Umlaute deutsch. */
var vodCmp = (function () {
    try { if (typeof Intl !== "undefined" && Intl.Collator) {
        var c = new Intl.Collator("de", { numeric: true, sensitivity: "base" });
        return function (a, b) { return c.compare(String(a.name || "").trim(), String(b.name || "").trim()); };
    } } catch (e) {}
    return function (a, b) {
        return String(a.name || "").trim().localeCompare(String(b.name || "").trim(), "de", { numeric: true, sensitivity: "base" });
    };
})();
function vodSortApply(scope, list) {
    var mode = vodSortMode(scope);
    state.vodSorted = state.vodSorted || {};
    var c = state.vodSorted[scope];
    if (c && c.mode === mode && c.src === list && c.len === (list || []).length) return c.out;
    var out = list || [];
    if (mode === "name") out = out.slice().sort(vodCmp);
    state.vodSorted[scope] = { mode: mode, src: list, len: out.length, out: out };
    return out;
}

/* =====================================================================
 *  Menu-Overlay (Menu-Taste: Verwaltung — Parität Android Sort/Mark-Dialog)
 * ===================================================================== */

var menuState = { scope: null, cat: null, ch: null, mode: 0, marked: [] };

function menuRefresh() {
    if (menuState.scope === "live") {
        makeCatPrefs("live").applyTo(state.categories);
        renderLiveCategories();
        renderLiveChannels();
    } else if (menuState.scope === "movies") renderMovies();
    else if (menuState.scope === "series") renderSeries();
}

function menuButton(label, cls, onclick) {
    var b = document.createElement("button");
    b.className = "menu-btn" + (cls ? " " + cls : "");
    b.textContent = label;
    b.setAttribute("data-btn", label);
    b.onclick = function () {
        /* Viele Menue-Aktionen bauen das Menue neu auf (renderCatMenuMode
           setzt #menu-body per innerHTML zurueck). Dabei wurde jedes Mal
           der Fokus auf BODY geworfen - bei 112 Kategorien hiess das nach
           jedem Verschieben wieder von vorn scrollen. Jetzt wird die
           Beschriftung gemerkt und nach dem Neuaufbau derselbe Button
           erneut fokussiert. */
        menuState.lastBtn = label;
        onclick();
        setTimeout(function () { fokusMenuBtn(menuState.lastBtn); }, 0);
    };
    return b;
}

window.fokusMenuBtn = function (label) {
    var ov = document.getElementById("menu-overlay");
    if (!ov || ov.classList.contains("hidden")) return false;
    var buttons = document.querySelectorAll("#menu-body .menu-btn");
    var i;
    if (label) {
        for (i = 0; i < buttons.length; i++) {
            if (!buttons[i].disabled && (buttons[i].textContent || "").indexOf(label) >= 0) {
                try { buttons[i].focus(); } catch (e) {}
                if (buttons[i].scrollIntoView) { try { buttons[i].scrollIntoView({ block: "nearest" }); } catch (e) {} }
                return true;
            }
        }
        /* Beschriftung wechselt (z.B. "Als Favorit" -> "Favorit entfernen"):
           ueber das Praefix suchen. */
        var kurz = (label || "").replace(/^[^A-Za-zÄÖÜäöüß]+/, "").split(" ")[0];
        if (kurz) {
            for (i = 0; i < buttons.length; i++) {
                if (!buttons[i].disabled && (buttons[i].textContent || "").indexOf(kurz) >= 0) {
                    try { buttons[i].focus(); } catch (e) {}
                    return true;
                }
            }
        }
    }
    /* Fallback: erster aktiver Button, damit der Fokus nicht auf BODY faellt */
    for (i = 0; i < buttons.length; i++) {
        if (!buttons[i].disabled) { try { buttons[i].focus(); } catch (e) {} return true; }
    }
    return false;
};

function openOverlay(title, bodyHtml) {
    document.getElementById("menu-title").textContent = title;
    var body = document.getElementById("menu-body");
    body.innerHTML = bodyHtml || "";
    document.getElementById("menu-overlay").classList.remove("hidden");
}

function closeMenu() {
    document.getElementById("menu-overlay").classList.add("hidden");
    menuState = { scope: null, cat: null, ch: null, mode: 0, marked: [] };
}

function openCatMenu(scope, cat, mode) {
    menuState.scope = scope;
    menuState.cat = cat;
    menuState.mode = mode || 0;
    /* openOverlayRaw() fehlte hier. renderCatMenuMode() baut das Menue nur
       in #menu-body - das Overlay blieb display:none, alle Buttons hatten
       width/height 0 und waren damit nicht fokussierbar. Aufgehen konnte
       das Menue nur, wenn pickCats() vorher das Overlay geoeffnet hatte;
       "Nach oben/unten" war per Fernbedienung unerreichbar. */
    openOverlayRaw("Kategorie verwalten", scope);
    renderCatMenuMode();
    setTimeout(function () { fokusMenuBtn("Nach oben"); }, 0);
}

function renderCatMenuMode() {
    var scope = menuState.scope;
    var cat = menuState.cat;
    var prefs = makeCatPrefs(scope);
    var all = makeCatPrefs(scope).applyTo; // placeholder
    var cats = scope === "live" ? state.categories : (scope === "movies" ? state.vodCategories : state.seriesCategories);
    var body = document.getElementById("menu-body");
    body.innerHTML = "";
    var titelEl = document.getElementById("menu-title");
    if (titelEl) {
        titelEl.textContent = menuState.mode === 2 ? "Kategorie umbenennen"
            : (menuState.mode === 1 ? "Mehrere markieren" : "Kategorie verwalten");
    }

    if (menuState.mode === 0) {
        var r = function (c) {
            var row = document.createElement("div");
            row.className = "menu-row";
            var modi = ["num", "name", "manual"];
            var modusLabel = { num: "Nummer", name: "A–Z", manual: "Manuell" };
            row.appendChild(menuButton(" → Sortierung: " + modusLabel[prefs.sortMode()], "mini", function () {
                var i = modi.indexOf(prefs.sortMode());
                prefs.setSortMode(modi[(i + 1) % modi.length]);
                menuRefresh();
                renderCatMenuMode();
            }));
            body.appendChild(row);
            var vis = prefs.applyTo(cats).filter(function (c2) { return c2.category_id === cat.category_id; });
            var first = vis.length === 0 || vis[0].category_id === cat.category_id;
            var last = vis.length > 0 && vis[vis.length - 1].category_id === cat.category_id;
            var up = menuButton("▲ Nach oben", first ? "disabled" : "", function () { prefs.moveUp(cat.category_id, cats); menuRefresh(); openCatMenu(scope, cat, 0); });
            var down = menuButton("▼ Nach unten", last ? "disabled" : "", function () { prefs.moveDown(cat.category_id, cats); menuRefresh(); openCatMenu(scope, cat, 0); });
            var top = menuButton("⤒ Anfang", first ? "disabled" : "", function () { prefs.moveTop(cat.category_id, cats); menuRefresh(); openCatMenu(scope, cat, 0); });
            var bot = menuButton("⤓ Ende", last ? "disabled" : "", function () { prefs.moveBottom(cat.category_id, cats); menuRefresh(); openCatMenu(scope, cat, 0); });
            row.appendChild(up); row.appendChild(down); row.appendChild(top); row.appendChild(bot);
            body.appendChild(row);
            var r2 = document.createElement("div");
            r2.className = "menu-row";
            r2.appendChild(menuButton("✏️ Umbenennen", "", function () {
                menuState.mode = 2;
                renderCatRenameInput(scope, cat, prefs);
            }));
            if (prefs.hasCustom(cat.category_id)) {
                r2.appendChild(menuButton("🔁 Originalname zurücksetzen", "", function () { prefs.setLabel(cat.category_id, ""); menuRefresh(); openCatMenu(scope, cat, 0); }));
            }
            r2.appendChild(menuButton("🎯 Mehrere markieren", "", function () {
                /* Workflow des Nutzers wie auf dem Desktop: beim Eintritt
                   ALLES markiert; abwaehlen, was weg; "Nur markierte
                   behalten" blendet den Rest komplett aus. */
                menuState.marked = prefs.applyTo(cats).map(function (c2) { return c2.category_id; });
                openCatMenu(scope, cat, 1);
            }));
            body.appendChild(r2);
            var r3 = document.createElement("div");
            r3.className = "menu-row";
            r3.appendChild(menuButton("🚫 " + prefs.isHidden(cat.category_id) ? "👁 Wieder einblenden" : "🚫 Ausblenden", prefs.isHidden(cat.category_id) ? "" : "danger", function () {
                if (prefs.isHidden(cat.category_id)) prefs.hideMany([]);
                // toggle: einblenden = aus hidden entfernen
                var h = prefs.hidden().filter(function (id) { return id !== cat.category_id; });
                lsSet(catK(scope, "hidden"), h);
                menuRefresh();
                openCatMenu(scope, cat, 0);
            }));
            r3.appendChild(menuButton("👁 Alle wieder einblenden", "", function () { prefs.unhideAll(); menuRefresh(); openCatMenu(scope, cat, 0); }));
            body.appendChild(r3);
            body.appendChild(menuButton("♻️ Alles zurücksetzen (Sortierung + Namen + Hidden)", "danger", function () {
                prefs.resetAll();
                menuRefresh();
                openCatMenu(scope, cat, 0);
            }));
        };
        r(prefs);
    } else if (menuState.mode === 1) {
        // MARKIERUNG: Buttons OBEN/KLEIN, Liste DARUNTER, MARKIERT = BEHALTEN
        var top = document.createElement("div");
        top.className = "menu-topbtns";
        var marked = menuState.marked;
        /* Komplette Liste (auch ausgeblendete), im aktiven Sortiermodus */
        var alle = function (list, p2) {
            var kopie = list.slice();
            if (p2.sortMode() === "name") kopie.sort(function (a2, b2) { return p2.labelOf(a2).localeCompare(p2.labelOf(b2), "de"); });
            var ord = p2.currentOrder(list);
            var sortiert = [];
            ord.forEach(function (id) { for (var q = 0; q < kopie.length; q++) if (String(kopie[q].category_id) === String(id)) { sortiert.push(kopie[q]); kopie.splice(q, 1); break; } });
            return sortiert.concat(kopie);
        };
        var visibleList = alle(cats, prefs);
        top.appendChild(menuButton("✅ Alle markieren", "mini", function () {
            menuState.marked = visibleList.map(function (c) { return c.category_id; });
            renderCatMenuMode();
        }));
        top.appendChild(menuButton("⬜ Aufheben", "mini", function () { menuState.marked = []; renderCatMenuMode(); }));
        top.appendChild(menuButton("▲ Block oben", "mini", function () {
            var ids = [];
            var cur = prefs.currentOrder(cats).slice();
            cur.forEach(function (id) { if (marked.indexOf(id) >= 0) ids.push(id); });
            if (ids.length > 0) {
                var moved = cur.filter(function (id) { return ids.indexOf(id) < 0; });
                prefs.saveOrder(ids.concat(moved));
                menuRefresh(); renderCatMenuMode();
            }
        }));
        top.appendChild(menuButton("▼ Block unten", "mini", function () {
            var ids = [];
            var cur = prefs.currentOrder(cats).slice();
            cur.forEach(function (id) { if (marked.indexOf(id) >= 0) ids.push(id); });
            if (ids.length > 0) {
                var moved = cur.filter(function (id) { return ids.indexOf(id) < 0; });
                prefs.saveOrder(moved.concat(ids));
                menuRefresh(); renderCatMenuMode();
            }
        }));
        top.appendChild(menuButton("🚫 Nur markierte behalten", "mini danger", function () {
            prefs.unhideAll();
            prefs.hideMany(prefs.currentOrder(cats).filter(function (id) { return menuState.marked.indexOf(id) < 0; }));
            menuRefresh(); renderCatMenuMode();
        }));
        top.appendChild(menuButton("🚫 Markierte ausblenden", "mini danger", function () {
            prefs.hideMany(menuState.marked);
            menuState.marked = [];
            menuRefresh(); renderCatMenuMode();
        }));
        top.appendChild(menuButton("✓ Fertig", "mini gold", function () { closeMenu(); }));
        body.appendChild(top);

        var counter = document.createElement("div");
        counter.className = "menu-counter";
        counter.textContent = "Markiert: " + menuState.marked.length + " von " + visibleList.length +
            " - OK waehlt an/ab, NUR MARKIERTE BEHALTEN blendet alle anderen aus";
        body.appendChild(counter);

        var list = document.createElement("div");
        list.className = "menu-list";
        visibleList.forEach(function (c) {
            var row = document.createElement("div");
            row.className = "menu-item" + (menuState.marked.indexOf(c.category_id) >= 0 ? " marked" : "");
            row.tabIndex = 0;                                  /* fokussierbar per Steuerkreuz */
            row.setAttribute("data-cat-id", c.category_id);    /* OK-Handling + Tests */
            row.textContent = (menuState.marked.indexOf(c.category_id) >= 0 ? "☑ " : "☐ ") + prefs.labelOf(c);
            row.onclick = function () {
                var i = menuState.marked.indexOf(c.category_id);
                if (i >= 0) menuState.marked.splice(i, 1); else menuState.marked.push(c.category_id);
                renderCatMenuMode();
            };
            list.appendChild(row);
        });
        body.appendChild(list);
    }
}

function renderCatRenameInput(scope, cat, prefs) {
    menuState.mode = 2;
    var body = document.getElementById("menu-body");
    body.innerHTML = "";
    var wrap = document.createElement("div");
    wrap.className = "menu-rename";
    var inp = document.createElement("input");
    inp.type = "text";
    inp.value = cat.category_name || "";
    inp.className = "menu-input";
    inp.placeholder = "Neuer Name…";
    wrap.appendChild(inp);
    var row = document.createElement("div");
    row.className = "menu-row";
    row.appendChild(menuButton("💾 Speichern", "gold", function () {
        prefs.setLabel(cat.category_id, inp.value);
        menuRefresh();
        openCatMenu(scope, cat, 0);
    }));
    row.appendChild(menuButton("✖ Abbrechen", "", function () { openCatMenu(scope, cat, 0); }));
    wrap.appendChild(row);
    body.appendChild(wrap);
    try { inp.focus(); } catch (e) {}
}

function openChanMenu(ch) {
    menuState.scope = "live";
    menuState.ch = ch;
    menuState.cat = null;
    var prefs = makeChanPrefs();
    var body = document.getElementById("menu-body");
    body.innerHTML = "";
    var pinOk = pinEnabled();
    if (!pinOk) {
        var note = document.createElement("div");
        note.className = "menu-note";
        note.textContent = "Hinweis: FSK-Sperre braucht eine PIN — zuerst in den Einstellungen PIN festlegen.";
        body.appendChild(note);
    }
    var r1 = document.createElement("div");
    r1.className = "menu-row";
    r1.appendChild(menuButton(prefs.isLocked(ch.stream_id) ? "🔓 FSK-Sperre aus" : "🔒 FSK-18 Sperre an", prefs.isLocked(ch.stream_id) ? "" : (pinOk ? "" : "disabled"), function () {
        prefs.setLocked(ch.stream_id, !prefs.isLocked(ch.stream_id));
        menuRefresh();
        openChanMenu(ch);
    }));
    body.appendChild(r1);
    var all = state.channels;
    var visible = prefs.apply(all).filter(function (c) { return !prefs.isHidden(c.stream_id); });
    var idx = -1;
    visible.forEach(function (c, i) { if (c.stream_id === ch.stream_id) idx = i; });
    var rFav = document.createElement("div");
    rFav.className = "menu-row";
    var istFav = !!state.favorites[ch.stream_id];
    rFav.appendChild(menuButton(istFav ? "★ Favorit entfernen" : "☆ Als Favorit merken", "", function () {
        if (istFav) delete state.favorites[ch.stream_id];
        else state.favorites[ch.stream_id] = true;
        lsSet(profileScope("fav"), state.favorites);
        menuRefresh();
        renderLiveChannels();
        openChanMenu(ch);
    }));
    body.appendChild(rFav);
    var r2 = document.createElement("div");
    r2.className = "menu-row";
    r2.appendChild(menuButton("▲ Nach oben", idx <= 0 ? "disabled" : "", function () { prefs.moveUp(ch.stream_id, all); menuRefresh(); openChanMenu(ch); }));
    r2.appendChild(menuButton("▼ Nach unten", idx < 0 || idx >= visible.length - 1 ? "disabled" : "", function () { prefs.moveDown(ch.stream_id, all); menuRefresh(); openChanMenu(ch); }));
    body.appendChild(r2);
    var r3 = document.createElement("div");
    r3.className = "menu-row";
    r3.appendChild(menuButton("🚫 Kanal ausblenden", "danger", function () {
        prefs.hideMany([ch.stream_id]);
        menuRefresh();
        closeMenu();
    }));
    r3.appendChild(menuButton("👁 Alle Kanäle wieder einblenden", "", function () { prefs.unhideAll(); menuRefresh(); openChanMenu(ch); }));
    body.appendChild(r3);
    body.appendChild(menuButton("♻️ Alles zurücksetzen (Kanal-Einstellungen)", "danger", function () {
        prefs.resetAll();
        menuRefresh();
        openChanMenu(ch);
    }));
    var note2 = document.createElement("div");
    note2.className = "menu-note";
    note2.textContent = "Gruppen verwalten: Einstellungen > Gruppen sortieren & ausblenden · Back schließt";
    body.appendChild(note2);
}

function pickCats(scope, cats) {
    menuState.scope = scope;
    var prefs = makeCatPrefs(scope);
    var body = document.getElementById("menu-body");
    openOverlayRaw("Kategorie wählen", scope);
    body.innerHTML = "";
    var note = document.createElement("div");
    note.className = "menu-note";
    note.textContent = "GELB ein/ausblenden · BLAU alle ein/ausblenden · OK = Menü der Kategorie";
    body.appendChild(note);
    var list = document.createElement("div");
    list.className = "menu-list";
    /* WICHTIG: hier ALLE Kategorien zeigen, nicht prefs.applyTo(cats).
       applyTo filtert ausgeblendete heraus - die waren damit fuer immer
       unsichtbar und liessen sich nie wieder einblenden. */
    (cats || []).forEach(function (c) {
        var row = document.createElement("div");
        var versteckt = prefs.isHidden(c.category_id);
        row.className = "menu-item cat-row" + (versteckt ? " cat-off" : "");
        row.setAttribute("data-cat-id", c.category_id);
        row.tabIndex = 0;
        row.textContent = (versteckt ? "○  " : "●  ") + prefs.labelOf(c);
        row.onclick = function () { openCatMenu(scope, c, 0); };
        list.appendChild(row);
    });
    body.appendChild(list);
}

function openOverlayRaw(title, scope) {
    document.getElementById("menu-title").textContent = title;
    document.getElementById("menu-overlay").classList.remove("hidden");
    pvStop();
    trailerQuell();
}

function trailerQuell() {
    var f = document.getElementById("trailer-frame");
    if (f && state.currentView !== "view-trailer") f.src = "";
}


/* =====================================================================
 *  v1.5.28: Kameras (öffentliche Webcams + eigene Sicherheitskameras)
 *  und adaptive Menüleiste: Tabs erscheinen nur, wenn es Inhalte gibt.
 * ===================================================================== */
/* Wird nach der Kamera-Recherche gefuellt: { name, country, type, url }.
   type: "hls" | "mjpeg" | "jpg" (jpg = Einzelbild mit Refresh)          */
var CAM_CHANNELS = [
    /* Nur öffentlich zugängliche Kameras, jede per HTTP geprüft (JPEG 200 bzw. HLS #EXTM3U).
       Typen: hls = LiveStream, jpg = Einzelbild mit Refresh. RTSP braucht einen Server. */
    { name: "Zugspitze Gipfelpanorama", country: "DE", type: "jpg", url: "https://www.foto-webcam.eu/webcam/zugspitze/current/1200.jpg", refresh: 60 },
    { name: "Eibsee mit Zugspitze", country: "DE", type: "jpg", url: "https://www.foto-webcam.eu/webcam/eibsee-nord/current/1200.jpg", refresh: 60 },
    { name: "Zell am See Seeufer", country: "AT", type: "jpg", url: "https://www.foto-webcam.eu/webcam/zellamsee/current/1200.jpg", refresh: 60 },
    { name: "Furkajoch Passstrasse", country: "AT", type: "jpg", url: "https://www.foto-webcam.eu/webcam/furkajoch/current/1200.jpg", refresh: 60 },
    { name: "Dornbirn Stadtpanorama", country: "AT", type: "jpg", url: "https://www.foto-webcam.eu/webcam/dornbirn/current/1200.jpg", refresh: 60 },
    { name: "Bludenz Zentrum", country: "AT", type: "jpg", url: "https://www.foto-webcam.eu/webcam/bludenz-zentrum/current/1200.jpg", refresh: 60 },
    { name: "Flensburger Hafen", country: "DE", type: "jpg", url: "https://www.foto-webcam.eu/webcam/flensburg/current/1200.jpg", refresh: 60 },
    { name: "Dachau Altstadt", country: "DE", type: "jpg", url: "https://www.foto-webcam.eu/webcam/dachau/current/1200.jpg", refresh: 60 },
    { name: "Opel-Zoo Kronberg", country: "DE", type: "jpg", url: "https://cam.opel-zoo.de/current.jpg", refresh: 30 },
    { name: "Brunnen Vierwaldstättersee", country: "CH", type: "jpg", url: "https://www.foto-webcam.eu/webcam/brunnen/current/1200.jpg", refresh: 60 },
    { name: "San Diego Zoo — Koala", country: "US", type: "hls", url: "https://zssd-koala.hls.camzonecdn.com/CamzoneStreams/zssd-koala/Playlist.m3u8", refresh: 0 },
    { name: "San Diego Zoo — Löwe", country: "US", type: "hls", url: "https://zssd-lion.hls.camzonecdn.com/CamzoneStreams/zssd-lion/Playlist.m3u8", refresh: 0 },
    { name: "San Diego Zoo — Schnabeltier", country: "US", type: "hls", url: "https://zssd-platypus.hls.camzonecdn.com/CamzoneStreams/zssd-platypus/Playlist.m3u8", refresh: 0 },
    { name: "San Francisco — I-80 Powell St", country: "US", type: "hls", url: "https://wzmedia.dot.ca.gov/D4/W80_at_Powell_St.stream/playlist.m3u8", refresh: 0 },
    { name: "Minneapolis — I-35 NB", country: "US", type: "hls", url: "https://video.dot.state.mn.us/public/D6-C132.stream/playlist.m3u8", refresh: 0 },
    { name: "Seattle — 12th Ave NE", country: "US", type: "hls", url: "https://61e0c5d388c2e.streamlock.net/live/12_NE_50.stream/playlist.m3u8", refresh: 0 },
    { name: "E39 Fidjane (Statens vegvesen)", country: "NO", type: "hls", url: "https://kamera.vegvesen.no/public/1029002_1/manifest.m3u8", refresh: 0 },
    { name: "Ribblehead Viaduct", country: "GB", type: "hls", url: "https://paxman.railcam.co.uk/Ribblehead_Viaduct/tracks-v1a1/mono.m3u8", refresh: 0 },
    { name: "Cianjur — Tugu Gentur", country: "ID", type: "hls", url: "https://atcs.cianjurkab.go.id:5443/LieApp/streams/BundaranTuguGentur.m3u8", refresh: 0 },
    { name: "Richmond — 14th & Dock", country: "US", type: "hls", url: "https://media-sfs6.vdotcameras.com:443/rtplive/richmondstream014/playlist.m3u8", refresh: 0 }
];



/* =====================================================================
 *  Jellyfin — Filme und Serien in die bestehenden Tabs (Stufe 2)
 *  Die Einträge werden so geformt wie Xtream-Einträge (stream_id "jf:<id>"),
 *  damit Liste, Fokus, Detailseite und Wiedergabe unverändert bleiben.
 * ===================================================================== */
function jfBild(it, breite) {
    var tags = it.ImageTags || {};
    if (!tags.Primary) return "";
    return jfBase() + "/Items/" + encodeURIComponent(it.Id) + "/Images/Primary?maxHeight=" +
        (breite || 420) + "&quality=88&tag=" + encodeURIComponent(tags.Primary) +
        "&api_key=" + encodeURIComponent(jfToken());
}

function jfGet(pfad) {
    return new Promise(function (res, rej) {
        var x = new XMLHttpRequest();
        x.open("GET", jfBase() + pfad, true);
        x.setRequestHeader("X-Emby-Token", jfToken());
        x.timeout = 12000;
        x.onload = function () {
            if (x.status !== 200) { rej(new Error("HTTP " + x.status)); return; }
            try { res(JSON.parse(x.responseText) || {}); } catch (e) { rej(new Error("nicht lesbar")); }
        };
        x.onerror = function () { rej(new Error("nicht erreichbar")); };
        x.ontimeout = function () { rej(new Error("Zeitüberschreitung")); };
        x.send();
    });
}


/* =====================================================================
 *  Zwei Quellen zusammenführen: Jellyfin (lokal) + IPTV-Line (Xtream)
 *  Fehlt eine Staffel lokal, wird sie aus der Line ergänzt — lokal hat
 *  Vorrang, die Line füllt nur Lücken.
 * ===================================================================== */
function normTitel(s) {
    return String(s || "").toLowerCase()
        .replace(/\((\d{4})\)/g, " ")
        .replace(/\b(19|20)\d{2}\b/g, " ")
        .replace(/[^a-z0-9äöüß]+/g, " ").trim();
}

/* Serien der Line merken, solange sie noch nicht von Jellyfin überschrieben sind. */
function lineSerienMerken() {
    if (state.providers && state.providers.length && state.seriesShows && state.seriesShows.length) {
        var nurLine = state.seriesShows.filter(function (s) { return !s.__jf; });
        if (nurLine.length) state.xtSeries = nurLine;
    }
    return state.xtSeries || [];
}

function lineSerieZu(serie) {
    var liste = state.xtSeries || [];
    if (!liste.length) return null;
    var n = normTitel(serie.name);
    for (var i = 0; i < liste.length; i++) {
        if (normTitel(liste[i].name) === n) return liste[i];
    }
    return null;
}

/* Folgen aus beiden Quellen; pro Staffel/Folge gewinnt die lokale Quelle. */
function episodenBeiderQuellen(serie) {
    var lokale = serie.__jf ? jfSerienInfo(serie) : Promise.resolve(null);
    var p = primaryProvider();
    var lineSerie = lineSerieZu(serie);
    var ausLine = (lineSerie && p) ? xtream(p, "get_series_info", { series_id: lineSerie.series_id }) : Promise.resolve(null);
    if (!lineSerie && !serie.__jf && p) ausLine = xtream(p, "get_series_info", { series_id: serie.series_id });

    return Promise.all([lokale, ausLine]).then(function (r) {
        var lokal = (r[0] && r[0].episodes) || {};
        var line = (r[1] && r[1].episodes) || {};
        var zusammen = {};
        Object.keys(lokal).forEach(function (sk) {
            zusammen[sk] = lokal[sk].map(function (e) { return e; });
        });
        var ergaenzt = 0;
        Object.keys(line).forEach(function (sk) {
            if (!zusammen[sk]) zusammen[sk] = [];
            var vorhanden = {};
            zusammen[sk].forEach(function (e) { vorhanden[String(parseInt(e.episode_num, 10) || 0)] = true; });
            line[sk].forEach(function (e) {
                if (!vorhanden[String(parseInt(e.episode_num, 10) || 0)]) {
                    e.__xt = true;                 /* nur in der Line vorhanden */
                    zusammen[sk].push(e); ergaenzt++;
                }
            });
        });
        return { episodes: zusammen, ergaenzt: ergaenzt, hatLine: !!(lineSerie || r[1]) };
    });
}

function jfVodLaden() {
    if (!jfBase() || !jfToken() || !jfUserId()) return Promise.resolve(false);
    var uid = jfUserId();
    var felder = "Fields=ProductionYear,RunTimeTicks,Overview,CommunityRating,ImageTags,Genres,MediaSources,RecursiveItemCount,ChildCount";
    return Promise.all([
        jfGet("/Users/" + uid + "/Items?IncludeItemTypes=Movie&Recursive=true&SortBy=SortName&Limit=800&" + felder),
        jfGet("/Users/" + uid + "/Items?IncludeItemTypes=Series&Recursive=true&SortBy=SortName&Limit=800&" + felder)
    ]).then(function (r) {
        /* Nur Einträge mit wirklich vorhandener Datei — sonst gibt es tote Kacheln. */
        function spielbar(it) { return !!(it && it.MediaSources && it.MediaSources.length); }
        var filme = (r[0].Items || []).filter(spielbar).map(function (it) {
            return {
                stream_id: "jf:" + it.Id, name: it.Name,
                stream_icon: jfBild(it), category_id: "jf-filme", categoryName: "Jellyfin",
                container_extension: "m3u8", __jf: true,
                rating_5based: it.CommunityRating ? (it.CommunityRating / 2) : 0,
                plot: it.Overview || "", year: it.ProductionYear || ""
            };
        });
        /* Serien ohne jede Folge ausblenden — aber nur, wenn die Zahl wirklich 0 ist. */
        var serien = (r[1].Items || []).filter(function (it) {
            var n = (it.RecursiveItemCount === undefined || it.RecursiveItemCount === null) ? it.ChildCount : it.RecursiveItemCount;
            return n === undefined || n === null || n > 0;
        }).map(function (it) {
            return {
                series_id: "jf:" + it.Id, name: it.Name, cover: jfBild(it),
                category_id: "jf-serien", categoryName: "Jellyfin", __jf: true,
                plot: it.Overview || "", genre: (it.Genres || []).join(", "),
                rating_5based: it.CommunityRating ? (it.CommunityRating / 2) : 0
            };
        });
        var rawF = (r[0].Items || []).length, rawS = (r[1].Items || []).length;
        /* v1.5.188: NICHT ersetzen - Jellyfin vorn, Line hinten (Name/ID als Schluessel).
           Vorher ueberschrieb ein spaeterer Line-Lauf die Jellyfin-Filme und umgekehrt. */
        function mischen(alt, neu, key) {
            var da = {};
            (neu || []).forEach(function (x) { da[String(x[key])] = true; });
            var out = (neu || []).slice();
            (alt || []).forEach(function (x) { if (!da[String(x[key])]) out.push(x); });
            return out;
        }
        var lineFilme = (state.vodMovies || []).filter(function (m) { return !m.__jf; });
        var lineCats = (state.vodCategories || []).filter(function (c) { return String(c.category_id).indexOf("jf-") !== 0; });
        if (filme.length) {
            state.vodMovies = mischen(lineFilme, filme, "stream_id");
            state.vodCategories = [{ category_id: "jf-filme", category_name: "Jellyfin" }].concat(lineCats);
        }
        var lineSerien = lineSerienMerken();
        if (serien.length && lineSerien.length) {
            var bekannt = {};
            serien.forEach(function (s) { bekannt[normTitel(s.name)] = true; });
            lineSerien.forEach(function (s) {
                if (!bekannt[normTitel(s.name)]) { s.__nurLine = true; serien.push(s); }
            });
        }
        if (serien.length) {
            var lineSerCats = (state.seriesCategories || []).filter(function (c) { return String(c.category_id).indexOf("jf-") !== 0; });
            state.seriesShows = serien;
            state.seriesCategories = [{ category_id: "jf-serien", category_name: "Jellyfin" }].concat(lineSerCats);
        }
        if (typeof tabsAnpassen === "function") tabsAnpassen();
        if (typeof renderMovies === "function" && state.currentView === "view-home") renderMovies();
        if (typeof renderSeries === "function" && state.currentView === "view-home") renderSeries();
        /* Diagnose am TV: zeigt, was Jellyfin wirklich geliefert hat. */
        var meld = document.getElementById("jf-msg2");
        if (meld) {
            var ohneF = rawF - filme.length, ohneS = rawS - serien.length;
            meld.textContent = "Jellyfin: " + filme.length + " Filme · " + serien.length + " Serien" +
                ((ohneF > 0 || ohneS > 0) ? "  (" + ohneF + "/" + ohneS + " ohne Datei ausgeblendet)" : "") +
                "  · Server: " + jfBase();
            meld.style.color = (filme.length || serien.length) ? "#3FB950" : "#E5484D";
        }
        var info = document.getElementById("jf-info");
        if (info) info.textContent = filme.length + " Filme · " + serien.length + " Serien";
        /* 1.5.216: Ladzeitpunkt merken - der Tab-Wechsel braucht ihn fuer die
           TTL-Pruefung (Liste neu laden, wenn sie zu alt ist). */
        state.jfZeit = Date.now();
        if (typeof tel1 === "function") tel1("JF-LADEN Filme=" + filme.length + " Serien=" + serien.length);
        return filme.length + serien.length;
    }).catch(function (e) {
        var meld = document.getElementById("jf-msg2");
        if (meld) { meld.textContent = "Jellyfin-Laden fehlgeschlagen: " + (e && e.message ? e.message : "?"); meld.style.color = "#E5484D"; }
        return false;
    });
}

/* Folgen einer Jellyfin-Serie in die Form bringen, die openSeriesDetail erwartet. */
function jfSerienInfo(serie) {
    var sid = String(serie.series_id).slice(3);
    var uid = jfUserId();
    return jfGet("/Shows/" + encodeURIComponent(sid) + "/Episodes?UserId=" + encodeURIComponent(uid) +
                 "&Fields=Overview,MediaSources&SortBy=ParentIndexNumber,IndexNumber").then(function (o) {
        var eps = {};
        (o.Items || []).filter(function (ep) { return ep.MediaSources && ep.MediaSources.length; }).forEach(function (ep) {
            var st = String(ep.ParentIndexNumber || 1);
            if (!eps[st]) eps[st] = [];
            eps[st].push({
                id: "jf:" + ep.Id,
                episode_num: ep.IndexNumber || (eps[st].length + 1),
                title: ep.Name || "",
                container_extension: "m3u8",
                __jf: true
            });
        });
        return { episodes: eps };
    });
}

/* =====================================================================
 *  Kamera-Server (Smartys CamViewer Bridge, optional)
 *  Der Bridge-Dienst laeuft auf einem PC (Windows/Linux) und stellt
 *  RTSP-Kameras als HLS bereit. Er muss zwei Dinge liefern:
 *    GET <server>/cams.json  →  [ {"name": "...", "url": "http://.../cam1/index.m3u8",
 *                                   "type": "hls" | "mjpeg" | "jpg", "refresh": 10}, ... ]
 *  und CORS erlauben:  Access-Control-Allow-Origin: *
 * ===================================================================== */
var CAM_LOCAL = [];

/* --- Quellen-Schalter (v1.5.52) --------------------------------------
 * Smartys Vorgabe: jede Kamera-/Stream-Quelle einzeln schaltbar. Die Flags
 * greifen an der DATENQUELLE, nicht nur im Rendering — sonst laedt die App
 * weiter, was der Nutzer abgeschaltet hat. Default: alle an (wie Android).
 *   src_firmen  = Firmen-Kameras (VLAN / CamViewer-Backend)
 *   src_frei    = freie Kameras (oeffentliche Webcams, CAM_CHANNELS)
 *   src_streams = freie Streams (Demo-Modus, DEMO_CHANNELS)
 * -------------------------------------------------------------------- */
function quelleFirmen() { return lsGet("src_firmen", "ein") !== "aus"; }
function quelleFrei() { return lsGet("src_frei", "ein") !== "aus"; }
function quelleStreams() { return lsGet("src_streams", "ein") !== "aus"; }

/* Sichtbares an die Schalter haengen: Demo-Einstieg und Wand-Knopf.
   Der Wand-Knopf haengt am SCHALTER, nicht an der geladenen Liste — sonst
   fehlt er genau dort, wo die Liste leer bleibt (Bueronetz). */
function quellenSchalterAnwenden() {
    var demo = document.getElementById("btn-demo");
    if (demo) demo.classList.toggle("hidden", !quelleStreams());
    var wall = document.getElementById("btn-cam-wall");
    if (wall) wall.classList.toggle("hidden", !quelleFirmen());
}

/* Schalter umlegen und SOFORT wirksam machen: Datenquelle neu laden bzw.
   verwerfen, Liste/Menue/Tab nachziehen, Einstellungen neu zeichnen. */
function quelleUmschalten(key) {
    lsSet(key, lsGet(key, "ein") === "ein" ? "aus" : "ein");
    if (key === "src_firmen") {
        if (quelleFirmen()) {
            camServerLaden().then(function () {
                if (state.tab === "cam") renderCamGrid();
                if (typeof tabsAnpassen === "function") tabsAnpassen();
            });
        } else {
            CAM_LOCAL = []; CAM_FIRMEN = [];
            if (state.camWall) wandSchliessen();
            if (state.camHls) { try { state.camHls.destroy(); } catch (e) {} state.camHls = null; }
        }
    }
    quellenSchalterAnwenden();
    if (state.tab === "cam") renderCamGrid();
    if (typeof tabsAnpassen === "function") tabsAnpassen();
    renderSettings();
}

function camServerUrl() { return (lsGet("camserver", "") || "").replace(/\/+$/, ""); }

/* Firmen-Kameras vom CamViewer-Backend: GET <base>/api/cameras liefert ein
   OBJEKT {"cameras":[{id,name,state}]}, kein Array. Wiedergabe ueber
   <base>/hls/<id>/index.m3u8 (ffmpeg-HLS); der Producer startet erst auf
   Anforderung, deshalb /api/stream/<id> einmal anstossen (idempotent). */
var CAM_FIRMEN = [];
/* Wiedergabe-Backend bestimmen: go2rtc (:1986) liefert nur die LISTE, seine
   HLS-Segmente parst webOS nicht. Das ffmpeg-Backend auf :8090 liefert
   /api/cameras + /hls/<id>/index.m3u8 und laeuft auf dem Fernseher. Deshalb
   wird fuer Firmen-Kameras die 8090-Adresse desselben Hosts genommen. */
function camBackendBasis(base) {
    if (!base) return "";
    if (/:1986(\/|$)/.test(base)) return base.replace(/:1986(\/|$)/, ":8090$1");
    return base;
}

function camFirmenLaden(base) {
    CAM_FIRMEN = [];
    if (!base || !quelleFirmen()) return Promise.resolve([]);
    var backend = camBackendBasis(base);
    return http("GET", backend + "/api/cameras", { timeout: 7000 }).then(function (xhr) {
        if (xhr.status !== 200) throw new Error("kein /api/cameras");
        var o = JSON.parse(xhr.responseText) || {};
        var liste = Array.isArray(o) ? o : (o.cameras || []);
        CAM_FIRMEN = liste.filter(function (c) {
            return c && c.id !== undefined && c.id !== null;
        }).map(function (c) {
            var id = String(c.id);
            return {
                id: id, name: c.name || ("Kamera " + id), country: "PC",
                type: "hls", lokal: true, firma: true, refresh: 0,
                url: backend + "/hls/" + encodeURIComponent(id) + "/index.m3u8"
            };
        });
        CAM_FIRMEN.forEach(function (c) {
            http("GET", backend + "/api/stream/" + encodeURIComponent(c.id), { timeout: 6000 })
                .catch(function () {});
        });
        return CAM_FIRMEN;
    }).catch(function () { CAM_FIRMEN = []; return []; });
}

function camServerLaden() {
    var base = camServerUrl();
    CAM_LOCAL = [];
    CAM_FIRMEN = [];
    if (!base) return Promise.resolve();
    if (!quelleFirmen()) return Promise.resolve();   /* Schalter AUS: gar nicht laden */
    /* Zwei Formate, automatisch erkannt:
       1. Smartys CamViewer Bridge:  <base>/cams.json  → [{name,url,type}]
       2. go2rtc (z. B. auf sickram): <base>/api/streams → {"halle":{...},...}
          HLS-URL je Stream: <base>/api/stream.m3u8?src=<name>
       go2rtc laeuft bereits für die Firmenkameras — dort muss nichts geändert werden.
       Parallel dazu das CamViewer-Backend (/api/cameras, ffmpeg-HLS) abfragen:
       das ist die Wiedergabequelle, die webOS auch dekodiert. */
    var liste = http("GET", base + "/cams.json", { timeout: 6000 }).then(function (xhr) {
        if (xhr.status !== 200) throw new Error("kein cams.json");
        var liste = JSON.parse(xhr.responseText);
        if (!Array.isArray(liste)) liste = (liste && liste.cams) || [];
        CAM_LOCAL = liste.filter(function (c) { return c && c.url; }).map(function (c) {
            return { id: String(c.id || c.name || c.url), name: c.name || "Kamera", country: "PC",
                     type: c.type || "hls", url: c.url, refresh: c.refresh || 10, lokal: true };
        });
    }).catch(function () {
        /* Fallback: go2rtc */
        return http("GET", base + "/api/streams", { timeout: 6000 }).then(function (xhr) {
            if (xhr.status !== 200) throw new Error("kein go2rtc");
            var o = JSON.parse(xhr.responseText) || {};
            var out = [];
            Object.keys(o).forEach(function (name) {
                if (name === "wall") return;                 /* Sammelbild auslassen */
                out.push({
                    id: name,
                    name: name.charAt(0).toUpperCase() + name.slice(1),
                    country: "PC", type: "hls", lokal: true,
                    url: base + "/api/stream.m3u8?src=" + encodeURIComponent(name)
                });
            });
            CAM_LOCAL = out;
        }).catch(function () { CAM_LOCAL = []; });
    });
    return Promise.all([liste, camFirmenLaden(base)]).then(function () {});
}

/* Alle Kameras je nach Quellen-Schalter: Firmen (Backend + Bridge) zuerst,
   dann die oeffentlichen. Gleiche URL nur einmal. */
function camListe() {
    var liste = [];
    if (quelleFirmen()) liste = liste.concat(CAM_FIRMEN, CAM_LOCAL);
    if (quelleFrei()) liste = liste.concat(CAM_CHANNELS);
    /* v1.5.187: Dieselbe Kamera kommt oft von BEIDEN Quellen (go2rtc /api/streams
       und CamViewer /api/cameras) mit unterschiedlicher Stream-URL -> nach URL
       entdoppelt blieb sie doppelt stehen. Jetzt Schluessel = Name. */
    var seen = {};
    return liste.filter(function (c) {
        if (!c || !c.url) return false;
        var key = (c.name || "").toString().trim().toLowerCase();
        if (!key) key = c.url;
        if (seen[key]) return false;
        seen[key] = true;
        return true;
    });
}


/* =====================================================================
 *  Kamera-Server automatisch im Heimnetz finden (v1.5.33)
 *  Sucht im eigenen /24 nach go2rtc (Port 1986) und nach der
 *  Smartys-CamViewer-Bridge (Port 8090). Nichts verlässt das Heimnetz.
 * ===================================================================== */
function camServerKandidaten() {
    return [
        { port: 1986, pfad: "/api/streams", name: "go2rtc" },
        { port: 8090, pfad: "/cams.json", name: "CamViewer Bridge" }
    ];
}

/* Eigene LAN-Adresse über luna (dieselbe Abfrage wie für den QR-Code). */
function camScanIp() {
    return new Promise(function (res) {
        if (state.qrIp) { res(state.qrIp); return; }
        qrwebIp(function (ip) { res(ip || ""); });
    });
}

/* Einen Host prüfen. */
function camProbe(ip, k, ms) {
    return new Promise(function (res) {
        try {
            var x = new XMLHttpRequest();
            x.open("GET", "http://" + ip + ":" + k.port + k.pfad, true);
            x.timeout = ms || 700;
            x.onload = function () {
                if (x.status !== 200) { res(null); return; }
                var ok = false;
                try { ok = !!JSON.parse(x.responseText); } catch (e) { ok = false; }
                res(ok ? { ip: ip, port: k.port, art: k.name, base: "http://" + ip + ":" + k.port } : null);
            };
            x.onerror = function () { res(null); };
            x.ontimeout = function () { res(null); };
            x.send();
        } catch (e) { res(null); }
    });
}

/* /24 durchsuchen: 24 Hosts gleichzeitig, damit es auf dem TV schnell bleibt. */
function camServerFinden() {
    return camScanIp().then(function (ip) {
        if (!ip) return [];
        var teile = ip.split(".");
        if (teile.length !== 4) return [];
        var praefix = teile.slice(0, 3).join(".") + ".";
        var hosts = [];
        for (var i = 1; i <= 254; i++) hosts.push(praefix + i);
        var kand = camServerKandidaten();
        var treffer = [], idx = 0;

        function runde() {
            var batch = [];
            for (var b = 0; b < 24 && idx < hosts.length; b++) {
                var host = hosts[idx++];
                kand.forEach(function (k) {
                    batch.push(camProbe(host, k, 650).then(function (r) {
                        if (r && !treffer.some(function (t) { return t.base === r.base; })) treffer.push(r);
                    }));
                });
            }
            if (!batch.length) return Promise.resolve(treffer);
            return Promise.all(batch).then(function () {
                if (treffer.length) return treffer;      /* früh abbrechen: gefunden */
                return runde();
            });
        }
        return runde();
    });
}

function camServerSuchen() {
    var info = document.getElementById("camscan-info");
    var st = document.getElementById("camserver-status");
    if (!quelleFirmen()) {
        /* Schalter AUS: der Scan ins Firmen-/Kamera-Netz unterbleibt ganz. */
        if (info) {
            info.classList.remove("hidden");
            info.textContent = "Firmen-Kameras sind abgeschaltet — in den Einstellungen einschalten.";
        }
        return;
    }
    if (info) { info.classList.remove("hidden"); info.textContent = "Suche im Heimnetz…"; }
    if (st) st.textContent = "suche…";
    camServerFinden().then(function (treffer) {
        if (!treffer.length) {
            if (info) info.textContent = "Kein Server gefunden. Läuft das Zusatzpaket? Adresse sonst manuell per QR eintragen.";
            renderSettings();
            return;
        }
        var t = treffer[0];
        lsSet("camserver", t.base);
        if (info) info.textContent = "Gefunden: " + t.art + " auf " + t.ip + " (Port " + t.port + ")";
        camServerLaden().then(function () {
            renderSettings();
            if (typeof tabsAnpassen === "function") tabsAnpassen();
            if (state.tab === "cam") renderCamGrid();
        });
    }).catch(function () {
        if (info) info.textContent = "Suche fehlgeschlagen.";
        renderSettings();
    });
}


/* =====================================================================
 *  Jellyfin-Anbindung (v1.5.34)
 *  Server im Heimnetz suchen, anmelden, Bibliotheken als Filme/Serien
 *  anzeigen. Token liegt lokal (localStorage), Passwort wird nicht gespeichert.
 * ===================================================================== */
var JF_CLIENT = 'MediaBrowser Client="SmartysPlayer", Device="webOS", DeviceId="webos-1", Version="1.5"';

function jfBase() { return (lsGet("jfserver", "") || "").replace(/\/+$/, ""); }
function jfToken() { return lsGet("jftoken", ""); }
function jfUserId() { return lsGet("jfuser", ""); }

/* Server im /24 suchen (Port 8096). */
function jfSuchen() {
    return camScanIp().then(function (ip) {
        /* Ohne luna-Antwort (fehlende Rechte) trotzdem suchen: erst die bekannte
           Server-Adresse, dann die ueblichen Heimnetz-Praefixe. */
        var praefixe = [];
        if (ip && ip.split(".").length === 4) praefixe.push(ip.split(".").slice(0, 3).join(".") + ".");
        var bekannt = (lsGet("jfserver", "") || lsGet("camserver", "") || "").replace(/^https?:\/\//, "");
        if (bekannt && bekannt.split(".").length === 4) praefixe.push(bekannt.split(".").slice(0, 3).join(".") + ".");
        ["192.168.1.", "192.168.0.", "192.168.4.", "10.0.0."].forEach(function (p) {
            if (praefixe.indexOf(p) < 0) praefixe.push(p);
        });
        var hosts = [], i;
        praefixe.forEach(function (pr) { for (i = 1; i <= 254; i++) hosts.push(pr + i); });
        var treffer = [], idx = 0;
        function probe(host) {
            return new Promise(function (res) {
                try {
                    var x = new XMLHttpRequest();
                    x.open("GET", "http://" + host + ":8096/System/Info/Public", true);
                    x.timeout = 1200;
                    x.onload = function () {
                        try {
                            var o = JSON.parse(x.responseText);
                            if (o && o.Version) res({ base: "http://" + host + ":8096", name: o.ServerName || "", version: o.Version });
                            else res(null);
                        } catch (e) { res(null); }
                    };
                    x.onerror = function () { res(null); };
                    x.ontimeout = function () { res(null); };
                    x.send();
                } catch (e) { res(null); }
            });
        }
        function runde() {
            var batch = [];
            for (var b = 0; b < 24 && idx < hosts.length; b++) {
                (function (host) { batch.push(probe(host).then(function (r) { if (r) treffer.push(r); })); })(hosts[idx++]);
            }
            if (!batch.length) return Promise.resolve(treffer);
            return Promise.all(batch).then(function () { return treffer.length ? treffer : runde(); });
        }
        return runde();
    });
}

/* Anmelden: Benutzer + Passwort -> Token (wird lokal gespeichert). */

function jfCamQrZeigen() {
    var wrap = document.getElementById("jf-qr-wrap-cam");
    var hin = document.getElementById("jf-qr-hinweis-cam");
    if (!wrap || !hin) return;
    wrap.innerHTML = ""; wrap.style.display = "none";
    
    var pId = lsGet("player_id", "unknown");
    var u = "https://qr.smartys.tech/cam?id=" + pId;
    
    hin.textContent = "QR scannen und Kamera-Server am Handy eingeben:";
    hin.style.color = "#8FA3C8";
    wrap.style.display = "block";
    try { qrwebQr(u, wrap); } catch (eQ) { console.log("QR-Fehler", eQ); }
}

function jfAnmelden(base, user, pw) {
    return new Promise(function (res, rej) {
        var x = new XMLHttpRequest();
        x.open("POST", base + "/Users/AuthenticateByName", true);
        x.setRequestHeader("Content-Type", "application/json");
        x.setRequestHeader("Authorization", JF_CLIENT);
        x.timeout = 10000;
        x.onload = function () {
            if (x.status === 401) { rej(new Error("Anmeldung abgelehnt — Benutzer oder Passwort falsch")); return; }
            try {
                var o = JSON.parse(x.responseText);
                if (o && o.AccessToken) {
                    lsSet("jfserver", base);
                    lsSet("jftoken", o.AccessToken);
                    lsSet("jfuser", (o.User && o.User.Id) || "");
                    lsSet("jfname", (o.User && o.User.Name) || user);
                    /* Auto-Reconnect: Credentials sichern, damit der naechste
                       App-Start die Verbindung ohne Nachfrage wiederherstellt. */
                    lsSet("jfauto_pw", pw);
                    lsSet("jfauto_user", user);
                    setTimeout(function () { if (typeof jfVodLaden === "function") jfVodLaden(); }, 100);
                    res(o);
                } else rej(new Error("Anmeldung abgelehnt"));
            } catch (e) { rej(new Error("Antwort nicht lesbar")); }
        };
        x.onerror = function () { rej(new Error("Server nicht erreichbar")); };
        x.ontimeout = function () { rej(new Error("Zeitüberschreitung")); };
        x.send(JSON.stringify({ Username: user, Pw: pw }));
    });
}

/* Bibliotheken holen (Filme, Serien). */
function jfBibliotheken() {
    return new Promise(function (res, rej) {
        var base = jfBase(), tok = jfToken(), uid = jfUserId();
        if (!base || !tok || !uid) { rej(new Error("nicht angemeldet")); return; }
        var x = new XMLHttpRequest();
        x.open("GET", base + "/Users/" + uid + "/Views", true);
        x.setRequestHeader("X-Emby-Token", tok);
        x.timeout = 10000;
        x.onload = function () {
            try { res((JSON.parse(x.responseText) || {}).Items || []); }
            catch (e) { rej(new Error("Antwort nicht lesbar")); }
        };
        x.onerror = function () { rej(new Error("Server nicht erreichbar")); };
        x.ontimeout = function () { rej(new Error("Zeitüberschreitung")); };
        x.send();
    });
}

function jfAnzeigen() {
    var panel = document.getElementById("jf-panel");
    if (!panel) return;
    panel.classList.remove("hidden");
    var s = document.getElementById("jf-server"), u = document.getElementById("jf-user"), i = document.getElementById("jf-info");
    if (s) s.textContent = jfBase() ? jfBase().replace(/^https?:\/\//, "") : "—";
    if (u) u.textContent = lsGet("jfname", "") || "—";
    if (i) i.textContent = jfToken() ? "angemeldet" : "nicht angemeldet";
    if (jfToken()) {
        jfBibliotheken().then(function (bibs) {
            var filme = bibs.filter(function (b) { return b.CollectionType === "movies"; });
            var serien = bibs.filter(function (b) { return b.CollectionType === "tvshows"; });
            if (i) i.textContent = "angemeldet · " + filme.length + " Film-Bibliothek(e), " + serien.length + " Serien-Bibliothek(e)";
        }).catch(function (e) { if (i) i.textContent = "angemeldet, Bibliotheken: " + e.message; });
    }
}

function jfSuchenUndZeigen() {
    var i = document.getElementById("jf-info");
    jfAnzeigen();
    if (i) i.textContent = "suche im Heimnetz…";
    jfSuchen().then(function (t) {
        if (!t.length) { if (i) i.textContent = "kein Jellyfin gefunden — Adresse per QR eintragen"; return; }
        lsSet("jfserver", t[0].base);
        if (i) i.textContent = "gefunden: " + (t[0].name || "Jellyfin") + " " + t[0].version;
        jfAnzeigen();
    });
}

/* --------------------- adaptive Menüleiste -------------------------- */
function tabsAnpassen() {
    var hatLive = (state.channels && state.channels.length > 0) || !!state.demo;
    var hatVod = !!(state.vodMovies && state.vodMovies.length);
    var hatSer = !!(state.seriesShows && state.seriesShows.length);
    var hatCam = !!(camListe().length);
    /* v1.5.57: Das Menue bleibt vollstaendig sichtbar. Vorher verschwanden
       Filme/Serien/Meine Liste, sobald eine Quelle leer war (z. B. Jellyfin
       ohne Key) - dann war die Quelle in den Einstellungen nicht mehr
       erreichbar (Vorgabe Smarty 26.11.2026). Leere Ansichten zeigen einen
       Hinweis statt eines fehlenden Reiters. */
    var sicht = {
        live: true,
        movies: true,
        series: true,
        watch: true,
        epg: hatLive,
        cam: true,      /* Kamera-Reiter bleibt, auch wenn die Liste (noch) leer ist */
        downloads: false            /* auf dem Fernseher gibt es keinen Download */
    };
    var __epgBtn = document.getElementById("btn-epg");
    if (__epgBtn) __epgBtn.classList.toggle("hidden", !hatLive);
    var tabs = document.querySelectorAll("#main-tabs .tab");
    var ersterSichtbar = null;
    for (var i = 0; i < tabs.length; i++) {
        var key = tabs[i].getAttribute("data-tab");
        var an = !!sicht[key];
        tabs[i].classList.toggle("hidden", !an);
        if (an && !ersterSichtbar) ersterSichtbar = key;
    }
    /* Wenn der aktive Tab verschwindet, auf den ersten sichtbaren wechseln. */
    var aktiv = null;
    for (var j = 0; j < tabs.length; j++) if (tabs[j].classList.contains("active")) { aktiv = tabs[j].getAttribute("data-tab"); break; }
    if (aktiv && sicht[aktiv] === false && ersterSichtbar && state.currentView === "view-home") {
        activateTab(ersterSichtbar);
    }
    /* v1.5.52: Demo-Einstieg und Wand-Knopf folgen den Quellen-Schaltern. */
    if (typeof quellenSchalterAnwenden === "function") quellenSchalterAnwenden();
    return sicht;
}

/* --------------------------- Kamera-Liste --------------------------- */
function renderCamGrid() {
    var grid = document.getElementById("cam-grid");
    if (!grid) return;
    grid.innerHTML = "";
    var cnt = document.getElementById("cam-count");
    var alle = camListe();
    if (cnt) cnt.textContent = Tk("count.cams", { n: alle.length });
    alle.forEach(function (c, i) {
        var d = document.createElement("div");
        d.className = "cam-tile";
        d.setAttribute("tabindex", "0");
        d.setAttribute("data-cam-i", String(i));
        var t = document.createElement("div");
        t.className = "cam-tile-name";
        t.textContent = c.name;
        var s = document.createElement("div");
        s.className = "cam-tile-sub";
        s.textContent = (c.lokal ? "PC" : (c.country || "")) + (c.type === "hls" ? " · Live" : "");
        d.appendChild(t); d.appendChild(s);
        d.onclick = function () { openCam(i); };
        grid.appendChild(d);
    });
    if (typeof i18nApply === "function" && state.lang) setTimeout(i18nApply, 0);
}

/* hls.js-Optionen fuer Kameras — EIN Ort fuer Live-Anlauf und Retries
   (Einzelbild in openCam und die Kacheln der Kamera-Wand nutzen sie beide). */
function camHlsConfig() {
    return {
        liveDurationInfinity: true,
        manifestLoadingMaxRetry: 6,
        manifestLoadingRetryDelay: 700,
        levelLoadingMaxRetry: 6,
        fragLoadingMaxRetry: 6
    };
}

function openCam(i) {
    var c = camListe()[i];
    if (!c) return;
    var box = document.getElementById("cam-player");
    var stage = document.getElementById("cam-stage");
    var tit = document.getElementById("cam-title");
    if (!box || !stage) return;
    if (tit) tit.textContent = c.name;
    stage.innerHTML = "";
    box.classList.remove("hidden");
    if (c.type === "hls") {
        var v = document.createElement("video");
        v.setAttribute("playsinline", "");
        v.autoplay = true; v.muted = true; v.controls = false;
        v.className = "cam-video";
        stage.appendChild(v);
        if (typeof Hls !== "undefined" && Hls.isSupported()) {
            if (state.camHls) { try { state.camHls.destroy(); } catch (e) {} state.camHls = null; }
            var h = new Hls(camHlsConfig());
            /* Kamera-Server (go2rtc) liefern beim ersten Abruf oft ein leeres
               Manifest, weil der Stream erst gestartet wird. Dann mit
               Cache-Buster erneut laden statt schwarz zu bleiben. */
            var versuche = 0;
            h.on(Hls.Events.ERROR, function (evt, data) {
                if (!data || !data.fatal) return;
                if (state.camHls !== h) return;
                /* Media-Fehler (fragParsingError durch Anlauf-Stueckwerk: die
                   ersten Fragmente eines go2rtc-on-demand-Starts enthalten noch
                   keinen Keyframe): NICHT neu laden — ein neuer loadSource
                   erzeugt am Server eine frische Session, deren Anfang wieder
                   ohne Keyframe kommt. Stattdessen MSE reparieren und das
                   naechste Fragment abwarten. */
                if (typeof Hls !== "undefined" && data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                    try { h.recoverMediaError(); } catch (e) {}
                    return;
                }
                versuche++;
                if (versuche > 8) return;
                setTimeout(function () {
                    if (state.camHls !== h) return;
                    try { h.loadSource(c.url + (c.url.indexOf("?") >= 0 ? "&" : "?") + "_r=" + Date.now()); } catch (e) {}
                }, Math.min(600 * versuche, 4000));
            });
            h.loadSource(c.url); h.attachMedia(v); state.camHls = h;
        } else {
            v.src = c.url;
        }
        var p = v.play(); if (p && p.catch) p.catch(function () {});
    } else {
        var img = document.createElement("img");
        img.className = "cam-img";
        img.onerror = function () { img.alt = Tk("cam.unreachable"); };
        img.src = c.url;
        stage.appendChild(img);
        if (c.type === "jpg") {
            state.camTimer = setInterval(function () {
                img.src = c.url + (c.url.indexOf("?") >= 0 ? "&" : "?") + "_=" + Date.now();
            }, (c.refresh || 10) * 1000);
        }
    }
    if (typeof i18nApply === "function" && state.lang) setTimeout(i18nApply, 0);
}

function closeCam() {
    var box = document.getElementById("cam-player");
    var stage = document.getElementById("cam-stage");
    if (state.camHls) { try { state.camHls.destroy(); } catch (e) {} state.camHls = null; }
    if (state.camTimer) { clearInterval(state.camTimer); state.camTimer = null; }
    if (stage) stage.innerHTML = "";
    if (box) box.classList.add("hidden");
    try { var g = document.getElementById("cam-grid"); if (g) g.focus(); } catch (e) {}
}

/* =====================================================================
 *  Kamera-Wand (v1.5.52) — Kiosk-Ansicht wie am Raspberry Pi
 *
 *  Raster aus den Firmen-Kameras: Spalten 1-4, je Kamera 1 oder 2 Felder
 *  (Dual-Lens belegt zwei Felder), ▲ schiebt in der Reihenfolge hoch.
 *  Layout (Spalten, Breiten, Reihenfolge) liegt PRO PROFIL in
 *  localStorage: "wand__<profilId>", Startwert Spalten = 3.
 *
 *  Optik: schwarzer Grund, KEIN Balken ueber dem Bild — der Name steht als
 *  kleiner Text (11 px) mit Schatten direkt auf dem Bild, Fokus gold.
 *  Wiedergabe ueber hls.js (camHlsStarten, dieselben Optionen wie openCam).
 *  Rueckweg: Knopf links oben UND Zurueck-Taste der Fernbedienung.
 * ===================================================================== */
var wand = { spalten: 3, breiten: {}, reihenfolge: [] };
var wandHlsListe = [];      /* aktive hls.js-Instanzen der Wand */
var wandTimer = [];         /* gestaffelte Start-Timer und JPEG-Takte */

function camKey(c) { return String((c && (c.id || c.name)) || ""); }

/* Ausgangssprache Deutsch: T() faellt bei fehlender deutscher Tabelle auf
   Englisch zurueck — in der deutschen Oberflaeche waere das falsch. */
function wandText(de) { return (state.lang && state.lang !== "de") ? T(de) : de; }

/* v1.5.54: Raster-Modus. Der Server setzt die fuenf Kameras zu EINEM Bild
   zusammen (ffmpeg xstack auf pc-papa, Layout 3 Spalten, Halle 2 Felder breit).
   Der Fernseher dekodiert dann nur einen 1080p-Stream statt fuenf — das ist
   genau die Grenze, an der webOS vorher schwarz blieb. */
function wandRasterUrl() {
    var basis = camBackendBasis(camServerUrl());
    if (!basis) return "";
    return basis.replace(/\/$/, "") + "/hls/wall/index.m3u8";
}

function wandRasterUrls() {
    var basis = camBackendBasis(camServerUrl());
    if (!basis) return [];
    var b = basis.replace(/\/$/, "");
    var urls = [b + "/hls/wall/index.m3u8"];
    /* Ist als Server go2rtc (:1986) eingetragen, liegt das Sammelbild auf dem
       CamViewer-Backend :8090 desselben Rechners. */
    var alt = b.replace(/:1986\b/, ":8090").replace(/:8556\b/, ":8090").replace(/:8554\b/, ":8090");
    if (alt !== b) urls.push(alt + "/hls/wall/index.m3u8");
    return urls;
}

/* Wand-Sammelbild wie auf webOS: EIN Stream (der Server rechnet die 5 Kameras
   zu einem 1080p-Bild). Tizen weicht vom webOS-Player ab, deshalb drei Stufen:
   1) nativ  (video.src, wie webOS)   2) Hls.js   3) naechste Server-Adresse
   Bleibt alles erfolglos -> Kacheln, mit Klartext in der Kopfzeile. */
function wandRasterVideo() {
    var box = document.getElementById("cam-wall");
    var v = document.getElementById("cam-wall-raster-video");
    if (!v) {
        v = document.createElement("video");
        v.id = "cam-wall-raster-video";
        v.autoplay = true; v.playsInline = true; v.className = "cam-wall-raster";
        v.muted = true;          /* nicht stummer Autoplay wird abgelehnt */
        v.volume = 1.0;
        (box || document.body).appendChild(v);
    }
    v.addEventListener("playing", function () { try { v.muted = false; } catch (e) {} });
    return v;
}

function wandRasterAufgeben() {
    state.wandRaster = false;
    var rb = document.getElementById("btn-wall-raster");
    if (rb) rb.classList.remove("aktiv");
    var cnt = document.getElementById("cam-wall-count");
    if (cnt) cnt.textContent = "Sammelbild nicht verfügbar — Kacheln aktiv";
}

function wandRasterStarten(uIdx, mIdx) {
    var alle = wandRasterUrls();
    var cnt = document.getElementById("cam-wall-count");
    if (!alle.length) { if (cnt) cnt.textContent = "Kein Kamera-Server eingetragen"; return; }
    var u = uIdx || 0, m = mIdx || 0;
    if (u >= alle.length) { wandRasterAufgeben(); return; }
    var url = alle[u];

    state.wandRaster = true;
    var box = document.getElementById("cam-wall");
    if (box) box.classList.add("raster");
    var v = wandRasterVideo();

            /* alte Versuche sauber abraeumen */
    if (state.wandRasterHls) { try { state.wandRasterHls.destroy(); } catch (e) {} state.wandRasterHls = null; }
    try { v.pause(); } catch (e) {}
    try { v.removeAttribute("src"); v.load(); } catch (e) {}

    /* v1.5.192: Raster IMMER ueber Hls.js (Latenz-Regelung + Fehler-Recovery).
       Der native Pfad hing am alten Puffer und spielte Minuten spaeter weiter
       ("kurz aktuell, wieder alt"). */
    var kennung = "Hls.js";
    try {
        state.wandRasterHls = camHlsStarten(v, url, []);
        if (state.wandRasterHls && "liveSyncDurationCount" in state.wandRasterHls.config) {
            state.wandRasterHls.config.liveSyncDurationCount = 1;
            state.wandRasterHls.config.liveMaxLatencyDurationCount = 6;
        }
    } catch (eH) { state.wandRasterHls = null; v.src = url; kennung = "nativ"; }
    var p = v.play(); if (p && p.catch) p.catch(function () {});
    if (cnt) cnt.textContent = "Sammelbild lädt (" + kennung + ") …";

    if (state.wandRasterPruef) clearTimeout(state.wandRasterPruef);
    state.wandRasterPruef = setTimeout(function () {
        if (!state.wandRaster) return;
        var lebt = (!v.error && v.readyState >= 2 && v.currentTime > 0);
        if (lebt) {
            if (cnt) cnt.textContent = "Sammelbild läuft (" + kennung + ", " +
                (v.videoWidth || 0) + "×" + (v.videoHeight || 0) + ")";
            return;
        }
        /* naechste Stufe: erst Hls.js, dann andere Adresse */
        if (m === 0) { wandRasterStarten(u, 1); }
        else if (u + 1 < alle.length) { wandRasterStarten(u + 1, 0); }
        else { wandRasterAufgeben(); }
    }, 7000);

    /* Dauerwaechter wie auf webOS: haengt das Bild, neu laden. */
    if (state.wandRasterTimer) clearInterval(state.wandRasterTimer);
    var letzteZeit = -1, haenger = 0;
    state.wandRasterTimer = setInterval(function () {
        if (!state.wandRaster || !document.body.contains(v)) {
            clearInterval(state.wandRasterTimer); state.wandRasterTimer = null; return;
        }
        var jetzt = Math.round(v.currentTime * 10) / 10;

        /* (a) Latenz-Ausgleich: weiter als 8 s hinter dem Puffer-Ende ->
               an die Live-Kante springen, sonst laeuft das Bild Minuten nach. */
        try {
            var b = v.buffered;
            if (b && b.length) {
                var ende = b.end(b.length - 1);
                if (ende - v.currentTime > 8) {
                    v.currentTime = Math.max(0, ende - 0.3);
                    var c1 = document.getElementById("cam-wall-count");
                    if (c1) c1.textContent = "Sammelbild: an Live-Kante gesprungen";
                }
            }
        } catch (eLat) {}

        /* (b) steht das Bild ganz -> neu laden */
        if (jetzt === letzteZeit) {
            haenger++;
            if (haenger >= 2) { haenger = 0; wandRasterStarten(u, m); }
        } else { haenger = 0; letzteZeit = jetzt; }
    }, 4000);
}

function wandRasterStopp() {
    state.wandRaster = false;
    if (state.wandRasterTimer) { clearInterval(state.wandRasterTimer); state.wandRasterTimer = null; }
    var box = document.getElementById("cam-wall");
    if (box) box.classList.remove("raster");
    if (state.wandRasterPruef) { clearTimeout(state.wandRasterPruef); state.wandRasterPruef = null; }
    if (state.wandRasterHls) { try { state.wandRasterHls.destroy(); } catch (e) {} state.wandRasterHls = null; }
    var v = document.getElementById("cam-wall-raster-video");
    if (v) { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {} if (v.parentNode) v.parentNode.removeChild(v); }
}

/* Zustand der Quellen-Schalter in der Wand-Kopfzeile (v1.5.53). Der Knopf
   zeigt an, was gerade gilt — sonst weiss man nicht, ob "keine Kameras"
   an der Quelle oder am Schalter liegt. */
function wandSchalterZeichnen() {
    var paare = [["btn-wall-src-firmen", "Firmen-Kameras", quelleFirmen()],
                 ["btn-wall-src-frei", "Freie Kameras", quelleFrei()],
                 ["btn-wall-src-streams", "Freie Streams", quelleStreams()]];
    paare.forEach(function (p) {
        var b = document.getElementById(p[0]);
        if (!b) return;
        b.textContent = wandText(p[1]) + ": " + (p[2] ? "AN" : "AUS");
        b.classList.toggle("aus", !p[2]);
    });
}

/* Kameras der Wand: Firmen-Kameras. Ohne /api/cameras (Bridge/go2rtc)
   sind die lokalen Streams die Firmen-Kameras. */
function wandKameraListe() {
    if (!quelleFirmen()) return [];
    if (CAM_FIRMEN.length) return CAM_FIRMEN.slice();
    return CAM_LOCAL.filter(function (c) { return c && c.lokal; });
}

function wandLaden() {
    wand = { spalten: 3, breiten: {}, reihenfolge: [] };
    var o = lsGet(profileScope("wand"), null);
    if (!o || typeof o !== "object") return wand;
    var s = parseInt(o.spalten, 10);
    if (s >= 1 && s <= 4) wand.spalten = s;
    if (o.breiten && typeof o.breiten === "object") {
        Object.keys(o.breiten).forEach(function (k) {
            if (parseInt(o.breiten[k], 10) === 2) wand.breiten[k] = 2;
        });
    }
    if (Object.prototype.toString.call(o.reihenfolge) === "[object Array]") {
        wand.reihenfolge = o.reihenfolge.map(function (x) { return String(x); });
    }
    return wand;
}

function wandSpeichern() { lsSet(profileScope("wand"), wand); }

/* Reihenfolge: eigenes Layout zuerst, unbekannte Kameras hinten anhaengen
   (sonst verschwindet eine neu hinzugefuegte Kamera lautlos). */
function wandGeordnet() {
    var liste = wandKameraListe();
    var pos = {};
    wand.reihenfolge.forEach(function (id, i) { pos[String(id)] = i; });
    return liste.slice().sort(function (a, b) {
        var ia = pos[camKey(a)], ib = pos[camKey(b)];
        if (ia === undefined) ia = 9999;
        if (ib === undefined) ib = 9999;
        return ia - ib;
    });
}

/* Zeilen per Greedy ueber die Feldbreiten simulieren — daraus kommt die
   Kachelhoehe (kein fester Abzug, sonst rutscht die zweite Reihe raus). */
function wandZeilen(geordnet, spalten) {
    var belegt = 0, zeilen = 1;
    geordnet.forEach(function (c) {
        var b = (wand.breiten[camKey(c)] === 2 && spalten > 1) ? 2 : 1;
        if (belegt + b > spalten) { zeilen++; belegt = 0; }
        belegt += b;
    });
    return zeilen;
}

/* Einen Kamera-HLS in ein <video> haengen. Gleiche Fehlerstrategie wie im
   Einzelbild (openCam): Media-Fehler -> recoverMediaError, sonst
   Cache-Buster-Neuladen mit begrenzter Zahl. */
function camHlsStarten(video, url, merken) {
    if (typeof Hls === "undefined" || !Hls.isSupported()) {
        video.src = url;
        var pp = video.play(); if (pp && pp.catch) pp.catch(function () {});
        return null;
    }
    var h = new Hls(camHlsConfig());
    var versuche = 0, tot = false;
    h.on(Hls.Events.ERROR, function (evt, data) {
        if (!data || !data.fatal || tot) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            try { h.recoverMediaError(); } catch (e) {}
            return;
        }
        versuche++;
        if (versuche > 5) { tot = true; try { h.destroy(); } catch (e) {} return; }
        setTimeout(function () {
            if (tot) return;
            try { h.loadSource(url + (url.indexOf("?") >= 0 ? "&" : "?") + "_r=" + Date.now()); } catch (e) {}
        }, Math.min(700 * versuche, 3500));
    });
    h.loadSource(url);
    h.attachMedia(video);
    var p = video.play(); if (p && p.catch) p.catch(function () {});
    if (merken) merken.push(h);
    return h;
}

/* Eine Kachel-Innenflaeche: HLS im <video>, JPEG im Takt. Decoder gestaffelt
   starten — alle Kacheln gleichzeitig kosten auf dem TV Bilder. */
function wandKachelStarten(stage, c, i, breite) {
    if (c.type === "hls") {
        var v = document.createElement("video");
        v.setAttribute("playsinline", "");
        v.autoplay = true; v.muted = true; v.controls = false;
        v.className = "cam-wall-video";
        stage.appendChild(v);
        var anlauf = i * 1300 + (breite > 1 ? 5000 : 0);
        wandTimer.push(setTimeout(function () { camHlsStarten(v, c.url, wandHlsListe); }, anlauf));
    } else {
        var img = document.createElement("img");
        img.className = "cam-wall-img";
        img.onerror = function () { img.alt = Tk("cam.unreachable"); };
        img.src = c.url;
        stage.appendChild(img);
        if (c.type === "jpg") {
            wandTimer.push(setInterval(function () {
                img.src = c.url + (c.url.indexOf("?") >= 0 ? "&" : "?") + "_=" + Date.now();
            }, (c.refresh || 60) * 1000));
        }
    }
}

function wandZeichnen() {
    var grid = document.getElementById("cam-wall-grid");
    if (!grid) return;
    wandStopp();
    grid.innerHTML = "";
    grid.style.gridTemplateColumns = "repeat(" + wand.spalten + ", 1fr)";
    var liste = wandGeordnet();
    var cnt = document.getElementById("cam-wall-count");
    if (cnt) cnt.textContent = Tk("count.cams", { n: liste.length });
    wandSchalterZeichnen();
    var cols = document.querySelectorAll("#cam-wall .wall-col");
    for (var ci = 0; ci < cols.length; ci++) {
        var cn = parseInt(cols[ci].getAttribute("data-cols"), 10);
        cols[ci].classList.toggle("aktiv", cn === wand.spalten);
    }
    if (!liste.length) {
        grid.innerHTML = '<div class="cam-wall-empty">' +
            esc(wandText("Keine Firmen-Kameras gefunden.")) + "</div>";
        return;
    }
    var zeilen = wandZeilen(liste, wand.spalten);
    var h = grid.clientHeight || 900;
    var luecke = 6;
    var kachelH = Math.max(80, Math.floor((h - luecke * (zeilen - 1)) / zeilen));
    liste.forEach(function (c, i) {
        var key = camKey(c);
        var breite = (wand.breiten[key] === 2 && wand.spalten > 1) ? 2 : 1;

        var d = document.createElement("div");
        d.className = "cam-wall-tile";
        d.setAttribute("tabindex", "0");
        d.setAttribute("data-wand-key", key);
        d.style.gridColumn = "span " + breite;
        d.style.height = kachelH + "px";

        var stage = document.createElement("div");
        stage.className = "cam-wall-stage";
        d.appendChild(stage);
        wandKachelStarten(stage, c, i, breite);

        var nm = document.createElement("div");
        nm.className = "cam-wall-name";
        nm.textContent = c.name || "";
        d.appendChild(nm);

        var chips = document.createElement("div");
        chips.className = "cam-wall-chips";
        var bW = document.createElement("button");
        bW.className = "cam-wall-chip";
        bW.textContent = breite + "F";
        bW.onclick = function (ev) {
            if (ev) ev.stopPropagation();
            wandBreite(key, breite === 2 ? 1 : 2);
        };
        var bU = document.createElement("button");
        bU.className = "cam-wall-chip";
        bU.textContent = "▲";
        bU.onclick = function (ev) {
            if (ev) ev.stopPropagation();
            wandHoch(key);
        };
        chips.appendChild(bW);
        chips.appendChild(bU);
        d.appendChild(chips);
        grid.appendChild(d);
    });
}

function wandStopp() {
    wandRasterStopp();
    for (var i = 0; i < wandTimer.length; i++) {
        clearTimeout(wandTimer[i]); clearInterval(wandTimer[i]);
    }
    wandTimer = [];
    for (var j = 0; j < wandHlsListe.length; j++) {
        try { wandHlsListe[j].destroy(); } catch (e) {}
    }
    wandHlsListe = [];
    /* Serverseitige ffmpeg-Sitzungen freigeben (das Backend hat einen
       Stopp-Endpunkt) — sonst bleiben Transcode-Plaetze belegt. */
    var base = camServerUrl();
    if (base && CAM_FIRMEN.length) {
        CAM_FIRMEN.forEach(function (c) {
            http("GET", base + "/api/stream/stop/" + encodeURIComponent(c.id), { timeout: 4000 })
                .catch(function () {});
        });
    }
}

function wandFokusAuf(key) {
    var tiles = document.querySelectorAll("#cam-wall-grid .cam-wall-tile");
    for (var i = 0; i < tiles.length; i++) {
        if (tiles[i].getAttribute("data-wand-key") === key) {
            if (window.fokusSetzen) fokusSetzen(tiles[i]);
            return;
        }
    }
}

/* Eigenes Layout je Kamera: Breite in Feldern und Position in der Reihenfolge.
   Fokus bleibt auf dem Element, das der Nutzer gerade gedrueckt hat. */
function wandBreite(key, breite) {
    if (breite === 2 && wand.spalten < 2) breite = 1;
    if (breite === 2) wand.breiten[key] = 2; else delete wand.breiten[key];
    wandSpeichern();
    wandZeichnen();
    setTimeout(function () { wandFokusAuf(key); }, 40);
}

function wandHoch(key) {
    var ids = wandGeordnet().map(camKey);
    var i = ids.indexOf(key);
    if (i <= 0) return;
    var t = ids[i - 1]; ids[i - 1] = ids[i]; ids[i] = t;
    wand.reihenfolge = ids;
    wandSpeichern();
    wandZeichnen();
    setTimeout(function () { wandFokusAuf(key); }, 40);
}

function wandSpalten(n) {
    n = Math.max(1, Math.min(4, parseInt(n, 10) || 3));
    wand.spalten = n;
    wandSpeichern();
    wandZeichnen();
    setTimeout(function () {
        var b = document.querySelector('#cam-wall .wall-col[data-cols="' + n + '"]');
        if (b && window.fokusSetzen) fokusSetzen(b);
    }, 40);
}

/* Fernbedienung: geometrisch naechstes Ziel in der gedrueckten Richtung.
   Das Raster hat unterschiedlich breite Kacheln (2F) — eine lineare
   DOM-Reihenfolge fuehrt dort in die falsche Kachel. Gilt fuer die Wand UND
   das Kamera-Raster im Tab (beide brechen um). */
function geoNav(scope, key) {
    var alle = Array.prototype.slice.call(
        document.querySelectorAll(scope + " [tabindex], " + scope + " button"));
    alle = alle.filter(function (e) { return e.offsetParent !== null; });
    if (!alle.length) return true;
    var ae = document.activeElement;
    if (alle.indexOf(ae) < 0) {
        if (window.fokusSetzen) fokusSetzen(alle[0]);
        return true;
    }
    /* Kachel-Bedienung (1F/2F, ▲) liegt IM Bild: RUNTER fuehrt auf die Knoepfe
       der eigenen Kachel, HOCH von dort zurueck auf die Kachel — sonst waeren
       die Knoepfe der oberen Reihen per Fernbedienung unerreichbar. LINKS/
       RECHTS springt direkt zur Nachbarkachel (der eigene 1F-Knopf soll eine
       Rechts-Bewegung nicht aufhalten). Aus den Knoepfen fuehrt RUNTER in die
       naechste Reihe. */
    var aktTile = ae.closest ? ae.closest(".cam-wall-tile") : null;
    var istChip = !!(ae.classList && ae.classList.contains("cam-wall-chip"));
    if (aktTile && !istChip && key === 40) {
        var eigenChip = aktTile.querySelector(".cam-wall-chip");
        if (eigenChip) {
            if (window.fokusSetzen) fokusSetzen(eigenChip);
            return true;
        }
    }
    if (istChip && key === 38 && aktTile) {
        if (window.fokusSetzen) fokusSetzen(aktTile);
        return true;
    }
    var r = ae.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var best = null, bestScore = Infinity;
    for (var i = 0; i < alle.length; i++) {
        var e = alle[i];
        if (e === ae) continue;
        if (aktTile && !istChip && (key === 37 || key === 39)) {
            var eTile = e.closest ? e.closest(".cam-wall-tile") : null;
            if (eTile === aktTile) continue;          /* eigene Knoepfe ueberspringen */
        }
        /* Aus einem Knopf nach unten in die naechste KACHEL, nicht in deren
           Knopf — sonst wandert der Fokus von Knopf zu Knopf. */
        if (istChip && key === 40 && e.classList && e.classList.contains("cam-wall-chip")) continue;
        var q = e.getBoundingClientRect();
        var dx = (q.left + q.width / 2) - cx;
        var dy = (q.top + q.height / 2) - cy;
        var ok = (key === 38 && dy < -6) || (key === 40 && dy > 6) ||
                 (key === 37 && dx < -6) || (key === 39 && dx > 6);
        if (!ok) continue;
        var score = (key === 38 || key === 40)
            ? Math.abs(dy) + Math.abs(dx) * 2.5
            : Math.abs(dx) + Math.abs(dy) * 2.5;
        if (score < bestScore) { bestScore = score; best = e; }
    }
    if (best && window.fokusSetzen) fokusSetzen(best);
    return true;
}

function wandNav(key) { return geoNav("#cam-wall", key); }

function wandOeffnen() {
    if (!quelleFirmen()) return;
    var box = document.getElementById("cam-wall");
    if (!box) return;
    wandLaden();
    box.classList.remove("hidden");
    state.camWall = true;
    wandZeichnen();
    /* Standard der Wand: 1 Stream (Raster). Der Server rechnet den Zusammenschnitt,
       der Fernseher dekodiert nur EINEN Strom statt fuenf (Vorgabe Smarty 26.11.2026). */
    /* v1.5.190: Smarty will die EINE-Stream-Ansicht wie auf webOS als Standard.
       Sie wird erst gestartet, wenn die Wand sichtbar ist (sonst 0x0-Box). */
    setTimeout(function () {
        if (!state.camWall) return;
        wandRasterStarten();
        var rb = document.getElementById("btn-wall-raster");
        if (rb) rb.classList.add("aktiv");
    }, 400);
    setTimeout(function () {
        if (!state.camWall) return;
        var t = document.querySelector("#cam-wall-grid .cam-wall-tile") ||
                document.getElementById("btn-wall-back");
        if (t && window.fokusSetzen) fokusSetzen(t);
    }, 180);
    if (typeof i18nApply === "function" && state.lang) setTimeout(i18nApply, 0);
}

function wandSchliessen() {
    wandStopp();
    var box = document.getElementById("cam-wall");
    if (box) box.classList.add("hidden");
    state.camWall = false;
    var g = document.getElementById("cam-grid");
    if (g) { try { g.focus(); } catch (e) {} }
}

function onMenuKey() {
    var overlay = document.getElementById("menu-overlay");
    if (overlay && !overlay.classList.contains("hidden")) { closeMenu(); return true; }
    if (state.currentView !== "view-home") return false;
    var tab = null;
    var tabEls = document.querySelectorAll(".tab");
    for (var i = 0; i < tabEls.length; i++) {
        if (tabEls[i].classList.contains("active")) { tab = tabEls[i].getAttribute("data-tab"); break; }
    }
    var scope = tab === "movies" ? "movies" : tab === "series" ? "series" : "live";
    if (scope === "live") {
        var chId = document.activeElement ? document.activeElement.getAttribute("data-ch-id") : null;
        if (chId) {
            for (var j = 0; j < state.channels.length; j++) {
                if (String(state.channels[j].stream_id) === chId) { openChanMenu(state.channels[j]); return true; }
            }
        }
        var catId = document.activeElement ? document.activeElement.getAttribute("data-cat-id") : null;
        if (catId) {
            for (var k = 0; k < state.categories.length; k++) {
                if (String(state.categories[k].category_id) === catId) { openCatMenu("live", state.categories[k], 0); return true; }
            }
        }
        pickCats("live", state.categories);
    } else {
        var cats = scope === "movies" ? state.vodCategories : state.seriesCategories;
        var vcatId = document.activeElement ? document.activeElement.getAttribute("data-cat-id") : null;
        if (vcatId) {
            for (var m = 0; m < cats.length; m++) {
                if (String(cats[m].category_id) === vcatId) { openCatMenu(scope, cats[m], 0); return true; }
            }
        }
        pickCats(scope, cats);
    }
    return true;
}

/* =====================================================================
 *  Flow: Start -> PIN -> Profil -> Pairing/Home
 * ===================================================================== */

function startFlow() {
    /* Identität steht bereits fest — init() lässt startFlow erst nach
     * ensureIdentity() laufen; die Pairing-Anzeige braucht state.playerId. */
    ensureDefaultProfile();

    if (pinEnabled()) {
        show("view-pin");
        renderPinGate();
    } else if (getProfiles().length > 1) {
        show("view-profiles");
        renderProfiles();
    } else {
        afterUnlock();
    }
}

function renderPairQr() {
    /* QR nach Android-Vorbild: https://panel.smartys.tech/pair?mac=<ID>&pw=<PW>
       (Smartphone öffnet den Link → Player im Panel koppeln) */
    var box = document.getElementById("pair-qr");
    if (!box || typeof qrcode !== "function") return;
    var url = PANEL + "/pair?mac=" + encodeURIComponent(state.playerId) +
              "&pw=" + encodeURIComponent(state.pairingPw);
    var qr = null, v;
    for (v = 1; v <= 40; v++) {
        try {
            var q = qrcode(v, "M"); /* ECC M */
            q.addData(url);
            q.make();
            qr = q;
            break;
        } catch (e) { /* Version zu klein → nächste */ }
    }
    if (!qr) { box.innerHTML = ""; return; }

    /* Primärweg: reine HTML-Tabelle (100 % WebKit-kompatibel — kein
       inline-SVG/innerHTML, das ältere webOS-Kerne verschlucken).
       Fallback: Inline-SVG mit festen px-Attributen. */
    var ok = false;
    try {
        var n = qr.getModuleCount(), cell = 6, r, c, tr, td;
        var tbl = document.createElement("table");
        tbl.style.borderCollapse = "collapse";
        tbl.style.margin = "0";
        tbl.style.padding = "0";
        for (r = 0; r < n; r++) {
            tr = document.createElement("tr");
            for (c = 0; c < n; c++) {
                td = document.createElement("td");
                td.style.width = cell + "px";
                td.style.height = cell + "px";
                td.style.border = "none";
                td.style.background = qr.isDark(r, c) ? "#0B0E14" : "#FFFFFF";
                tr.appendChild(td);
            }
            tbl.appendChild(tr);
        }
        box.innerHTML = "";
        box.appendChild(tbl);
        ok = true;
    } catch (e) { /* → SVG-Fallback */ }

    if (!ok) {
        try {
            box.innerHTML = qr.createSvgTag(6, 1, null, null);
        } catch (e2) { box.innerHTML = ""; }
    }
}

function afterUnlock() {
    var hasProviders = lsGet("providers_json", null);
    if (hasProviders) {
        state.providers = hasProviders;
        state.token = lsGet("token", null);
        /* v1.3.1: erst der Cache (UI steht SOFORT), dann frischt das
           Netz im Hintergrund nach. Fuehlt sich an wie SIPTV: Liste ist
           beim zweiten Start ohne Ladebildschirm da. */
        cacheLaden().then(function (ausCache) {
            if (ausCache) {
                show("view-home");
                /* EPG ruhig hinterher, damit die Zeilen nachtragen */
                setTimeout(function () {
                    if (!state.xmltv) {
                        loadXmltv().then(function () {
                            if (state.tab === "epg") renderEpg();
                            if (state.currentView === "view-home" &&
                                (!state.tab || state.tab === "live")) renderLiveChannels();
                        }).catch(function () {});
                    }
                }, 1500);
                loadAll(true);
                return;
            }
            loadAll();
        }).catch(function () { loadAll(); });
    } else {
        document.getElementById("player-id").textContent = state.playerId;
        try {
            var dbg = document.getElementById("player-id-source");
            if (!dbg) {
                dbg = document.createElement("div");
                dbg.id = "player-id-source";
                dbg.style.cssText = "font-size:0.75em;color:#7f92b5;margin-top:6px;letter-spacing:0.3px";
                document.getElementById("player-id").parentNode.appendChild(dbg);
            }
            dbg.textContent = "Quelle: " + (lsGet("player_id_source", "?") || "?") + " · App " + APP_VERSION;
            /* Diagnose: zeigt und meldet, woraus die Player-ID abgeleitet wird.
             * Ohne diesen Wert laesst sich nicht pruefen, ob der Seed
             * geraete-eindeutig ist (duid/serial) oder ob die App wuerfelt. */
            try {
                if (window.SmartysIdentity && SmartysIdentity.deviceSeed) {
                    SmartysIdentity.deviceSeed().then(function (seed) {
                        dbg.textContent = "Quelle: " + (lsGet("player_id_source", "?") || "?") +
                                          " · App " + APP_VERSION + " · Seed " + (seed || "<leer>");
                        try {
                            var q = "?app=" + encodeURIComponent(APP_VERSION) +
                                    "&id=" + encodeURIComponent(state.playerId || "") +
                                    "&src=" + encodeURIComponent(lsGet("player_id_source", "?") || "?") +
                                    "&seed=" + encodeURIComponent(seed || "");
                            fetch("https://player.smartys.tech/probe" + q, { mode: "no-cors" }).catch(function () {});
                        } catch (e3) { /* Meldung darf nie blockieren */ }
                    });
                }
            } catch (e2) { /* Diagnose ist optional */ }
        } catch (e) {}
        document.getElementById("pairing-pw").textContent = state.pairingPw;
        renderPairQr();
        show("view-pairing");
    }
}

/* =====================================================================
 *  PIN-Gate UI
 * ===================================================================== */

function renderPinGate() {
    var pad = document.getElementById("pin-pad");
    pad.innerHTML = "";
    var keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"];
    var input = "";
    var err = document.getElementById("pin-err");

    function drawDots() {
        var d = document.getElementById("pin-dots");
        d.innerHTML = "";
        for (var i = 0; i < 6; i++) {
            var dot = document.createElement("span");
            dot.className = "dot" + (i < input.length ? " filled" : "");
            d.appendChild(dot);
        }
    }
    function submit(pin) {
        verifyPin(pin, function (ok) {
            if (ok) { afterUnlock(); }
            else { input = ""; drawDots(); err.classList.remove("hidden"); }
        });
    }
    keys.forEach(function (key) {
        var b = document.createElement("button");
        b.className = "pin-key";
        b.textContent = key;
        b.onclick = function () {
            err.classList.add("hidden");
            if (key === "C") { input = ""; }
            else if (key === "⌫") { input = input.slice(0, -1); }
            else if (input.length < 6) { input += key; if (input.length === 6) submit(input); }
            drawDots();
        };
        pad.appendChild(b);
    });
    drawDots();
}

/* =====================================================================
 *  Profil-UI
 * ===================================================================== */

function renderProfiles() {
    var grid = document.getElementById("profile-grid");
    grid.innerHTML = "";
    var profiles = getProfiles();
    profiles.forEach(function (p) {
        var d = document.createElement("div");
        d.className = "profile-card";
        d.innerHTML = '<div class="profile-avatar" style="background:' + p.color + '">' +
            esc(p.name.charAt(0).toUpperCase()) + '</div><div class="profile-name">' + esc(p.name) + '</div>';
        d.onclick = function () {
            lsSet("active_profile", p.id);
            state.activeProfile = p.id;
            loadProfileState();
            afterUnlock();
        };
        grid.appendChild(d);
    });
    var add = document.createElement("div");
    add.className = "profile-card";
    add.innerHTML = '<div class="profile-avatar add">＋</div><div class="profile-name">Neues Profil</div>';
    add.onclick = function () {
        var name = prompt("Profilname:");
        if (name && name.trim()) {
            var list = getProfiles();
            var colors = ["#FFC94D", "#6FCF9F", "#6FB1FF", "#FF9B9B", "#B48CFF", "#4FD1C5"];
            list.push({ id: "p" + Date.now(), name: name.trim(), color: colors[list.length % colors.length] });
            saveProfiles(list);
            renderProfiles();
        }
    };
    grid.appendChild(add);
}

/* =====================================================================
 *  Pairing-Flow
 * ===================================================================== */

function doPair() {
    // Identität kann (Neuinstallation) noch asynchron in Ermittlung sein
    ensureIdentity().then(_doPair);
}

function _doPair() {
    setPairMsg("Verbinde mit panel.smartys.tech…");
    show("view-loading");
    pair()
        .then(fetchProviders)
        .then(function () {
            lsSet("providers_json", state.providers);
            lsSet("token", state.token);
            return loadAll();
        })
        .then(function () { show("view-home"); })
        .catch(function (e) {
            if (e.message === "SEC") { showUnlock(); return; }
            show("view-pairing");
            document.getElementById("player-id").textContent = state.playerId;
            document.getElementById("pairing-pw").textContent = state.pairingPw;
            if (e.message === "EMPTY") setPairMsg("Noch keine Playlist hinterlegt. Auf der Website einrichten, dann erneut prüfen.", "error");
            else setPairMsg("Keine Verbindung: " + e.message, "error");
        });
}

/* =====================================================================
 *  Content laden
 * ===================================================================== */

function loadAll(hintergrund) {
    if (!hintergrund) {
        show("view-loading");
        document.querySelector("#view-loading .msg").textContent = "Lade Kanäle…";
    }
    /* Anbieter-Sperre: waehrend der Wiedergabe keine Nachladung — jede
     * zweite Anfrage kappt den Stream (max_connections=1). */
    if (hintergrund && state.currentPlayback) return Promise.resolve(state.channels || []);

    /* Mehrzeilen-Modus: alle aktiven Provider abfragen. Gruppen werden nach
       Namen zusammengefasst (wie Desktop 1.5.39), damit eine Gruppe nicht
       doppelt in der Seitenleiste steht. Gleiche Sendernamen aus zwei
       Leitungen erscheinen nur einmal. */
    /* Nur die AKTIVE Leitung laden. Vorher liefen alle im Panel
       hinterlegten Leitungen durch - bei vier Leitungen mit je ~21.000
       Sendern waren das 62 s Ladezeit und ein Vielfaches an Speicher,
       den der Fernseher nicht hat. Die aktive Leitung ist die erste
       aktive in state.providers (siehe primaryProvider). */
    var provs = [primaryProvider()];
    var msgEl = document.querySelector("#view-loading .msg");
    var fertig = 0;
    /* Sequenziell, aber jede Leitung wird SOFORT eingearbeitet:
       - parallel (4 x 21.000 Sender gleichzeitig) hat den TV ueberlastet:
         alle vier Anfragen hingen, nach 174 s noch kein Ergebnis
       - alles erst sammeln und am Ende verarbeiten kostet zusaetzlich
         ~80.000 Rohobjekte im Speicher, den der Fernseher nicht hat
       Dedupliziert wird beim Einlesen, die Rohantwort ist gleich danach
       wieder frei. */
    var gesehen = {}, canon = [];
    var namen = {}, all = [];
    var catNames = {};

    function ladeProv(pr, pi) {
        return xtream(pr, "get_live_categories").then(function (cl) {
            (cl || []).forEach(function (c) {
                var key = (c.category_name || "").trim().toLowerCase();
                if (!key || gesehen[key]) return;
                gesehen[key] = true;
                canon.push({ category_id: c.category_id, category_name: c.category_name });
                catNames[c.category_id] = c.category_name;
            });
            return xtream(pr, "get_live_streams").then(function (sl) {
                (sl || []).forEach(function (st) {
                    if ((st.name || "").indexOf("####") >= 0) return;
                    var key = (st.name || "").trim().toLowerCase();
                    if (namen[key]) return;
                    namen[key] = true;
                    st.__pi = pi;
                    st.categoryName = catNames[st.category_id] || "";
                    all.push(st);
                });
                fertig++;
                if (msgEl) {
                    msgEl.textContent = provs.length > 1
                        ? "Lade Kanäle… (" + fertig + " von " + provs.length + " Leitungen)"
                        : "Lade Kanäle… " + all.length + " Sender";
                }
            });
        });
    }

    var kette = Promise.resolve();
    provs.forEach(function (pr, pi) {
        kette = kette.then(function () { return ladeProv(pr, pi); });
    });
    kette = kette.then(function () {
        state.categories = canon;
        all.sort(function (a, b) { return (a.num || 0) - (b.num || 0); });
        state.channels = all;
    });
    return kette.then(function () {
            renderLiveCategories();
            renderLiveChannels();
            loadProfileState();
            cacheSpeichern();       /* v1.3.1: naechster Start steht sofort */
            if (!hintergrund) show("view-home");

            /* EPG im Hintergrund nachziehen — nur wenn es noch fehlt. */
            setTimeout(function () {
                if (!state.xmltv) {
                    loadXmltv().then(function () {
                        /* state.tab ist beim Live-Start null (nicht "live") —
                           vorher blieben die Zeilen nach dem EPG-Laden auf
                           "Keine EPG-Daten" stehen, bis irgendwer neu renderte. */
                        if (state.tab === "epg") renderEpg();
                        else if (state.currentView === "view-home" &&
                                 (!state.tab || state.tab === "live")) renderLiveChannels();
                    }).catch(function () {});
                }
            }, 1500);
        }).catch(function (e) {
            /* Hintergrund-Auffrischung darf niemals den gecachten,
               sichtbaren Stand wegwerfen. */
            if (hintergrund) return;
            show("view-pairing");
            setPairMsg("Laden fehlgeschlagen: " + e.message, "error");
        });
}

function loadVod() {
    var p = primaryProvider();
    return xtream(p, "get_vod_categories").then(function (cats) {
        state.vodCategories = cats || [];
        var catNames = {};
        state.vodCategories.forEach(function (c) { catNames[c.category_id] = c.category_name; });
        var lm = document.querySelector("#view-loading .msg");
        if (lm && state.currentView === "view-loading") lm.textContent = "Lade Filme… (große Liste, dauert einen Moment)";
        return xtream(p, "get_vod_streams").then(function (movies) {
            /* Nur die Felder behalten, die die App wirklich braucht -
               ﻿30.000 Filme mit allen Metadaten sprengen den TV-Speicher. */
            var schlank = (movies || []).map(function (m) {
                return {
                    stream_id: m.stream_id, name: m.name, stream_icon: m.stream_icon,
                    category_id: m.category_id, rating: m.rating,
                    container_extension: m.container_extension, plot: m.plot,
                    categoryName: catNames[m.category_id] || ""
                };
            });
            state.vodMovies = schlank;
            if (typeof tabsAnpassen === "function") setTimeout(tabsAnpassen, 0);
        });
    });
}
function loadSeries() {
    var p = primaryProvider();
    return xtream(p, "get_series_categories").then(function (cats) {
        state.seriesCategories = cats || [];
        var catNames = {};
        state.seriesCategories.forEach(function (c) { catNames[c.category_id] = c.category_name; });
        /* 1.5.203: Kategorien/Gruppen SOFORT einblenden, nicht auf die riesige
           8-MB-Serienliste warten. Sonst bleibt die Gruppenleiste ewig leer. */
        if (state.currentView === "view-home" && state.tab === "series") {
            try { renderSeries(); } catch (e) {}
        }
        var ls = document.querySelector("#view-loading .msg");
        if (ls && state.currentView === "view-loading") ls.textContent = "Lade Serien… (große Liste, dauert einen Moment)";
        return xtream(p, "get_series").then(function (shows) {
            var schlankS = (shows || []).map(function (s) {
                return {
                    series_id: s.series_id, name: s.name, cover: s.cover,
                    category_id: s.category_id, plot: s.plot, rating: s.rating,
                    categoryName: catNames[s.category_id] || ""
                };
            });
            state.seriesShows = schlankS;
        });
    });
}

/* =====================================================================
 *  XMLTV EPG (Provider-xmltv.php)
 * ===================================================================== */

/* v1.5.7: XMLTV-Parse aus dem Hauptthread ausgelagert.
   Vorher lief parseXmltv() synchron ueber 60–100 MB XML — die
   Fernbedienung war in dieser Zeit tot ("ich muss immer einen Augenblick
   warten"). Jetzt holt und parst ein Web Worker; der Hauptthread bekommt
   nur die fertige, gefilterte Struktur. */

function xmltvAusWorker(payload) {
    var byId = {}, src = payload.byId || {};
    for (var ch in src) {
        if (!Object.prototype.hasOwnProperty.call(src, ch)) continue;
        var a = src[ch], list = new Array(a.length);
        for (var i = 0; i < a.length; i++) {
            list[i] = { start: a[i][0], stop: a[i][1], title: a[i][2] };
        }
        byId[ch] = list;
    }
    return { byId: byId, byName: payload.byName || {}, ready: true, geladenUm: Date.now() };
}

/* Alter Weg (synchron) — bleibt als Rueckfallebene, falls ein Geraet keine
   Worker erlaubt oder der Worker nicht startet. */
function xmltvKlassisch(url) {
    return http("GET", url, { timeout: 30000 }).then(function (xhr) {
        if (xhr.status !== 200) throw new Error("HTTP " + xhr.status);
        state.xmltv = parseXmltv(xhr.responseText);
        /* Der Rohtext (bei grossen Anbietern 60-100 MB) bleibt sonst als
           xhr.responseText im Speicher haengen. Explizit freigeben. */
        try { xhr.responseText = null; } catch (e) {}
    }).catch(function () {
        state.xmltv = { byId: {}, byName: {}, ready: false };
    });
}

/* Merker fuer die Anbieter-Sperre: der Anbieter erlaubt genau EINEN
 * Anschluss pro Line, deshalb darf waehrend der Wiedergabe nichts
 * nachgeladen werden. Was ausfaellt, wird nach dem Stoppen nachgeholt. */
var anbieterSperre = { epgOffen: false };

/* 1.5.204: Ersatz-EPG vom eigenen Panel (identisch zu webOS v1.5.69).
   Wenn der Provider sein EPG nicht liefert (DNS-Wechsel, 403, Timeout),
   bleibt EPG komplett leer. Deshalb: erst Anbieter versuchen, sonst
   panel.smartys.tech/epg/<LAND>.xml laden (dort sind Zeiten abgeglichen). */
var EPG_BACKUP_LAND = "DE";
function epgBackupUrl() {
    return PANEL + "/epg/" + EPG_BACKUP_LAND + ".xml";
}
function xmltvHatDaten() {
    var x = state.xmltv;
    if (!x || !x.ready || !x.byId) return false;
    for (var k in x.byId) {
        if (Object.prototype.hasOwnProperty.call(x.byId, k)) return true;
    }
    return false;
}
function xmltvZusammenfuehren(providerEpg, backupEpg) {
    if (!providerEpg || !providerEpg.ready) return backupEpg || providerEpg;
    if (!backupEpg || !backupEpg.ready) return providerEpg;
    var merged = { byId: {}, byName: {}, ready: true,
        geladenUm: Math.max(providerEpg.geladenUm || 0, backupEpg.geladenUm || 0) };
    var k;
    /* Provider immer zuerst: vorhandene IDs und Namen werden nicht ersetzt. */
    for (k in providerEpg.byId || {}) {
        if (Object.prototype.hasOwnProperty.call(providerEpg.byId, k)) merged.byId[k] = providerEpg.byId[k];
    }
    for (k in providerEpg.byName || {}) {
        if (Object.prototype.hasOwnProperty.call(providerEpg.byName, k)) merged.byName[k] = providerEpg.byName[k];
    }
    for (k in backupEpg.byId || {}) {
        if (Object.prototype.hasOwnProperty.call(backupEpg.byId, k) &&
            (!merged.byId[k] || !merged.byId[k].length)) merged.byId[k] = backupEpg.byId[k];
    }
    for (k in backupEpg.byName || {}) {
        if (!Object.prototype.hasOwnProperty.call(backupEpg.byName, k)) continue;
        var altId = merged.byName[k];
        if (!altId || !merged.byId[altId] || !merged.byId[altId].length) merged.byName[k] = backupEpg.byName[k];
    }
    return merged;
}
function ladePanelEpgErgaenzend() {
    var providerEpg = state.xmltv;
    return loadXmltvUrl(epgBackupUrl()).then(function () {
        state.xmltv = xmltvZusammenfuehren(providerEpg, state.xmltv);
    }).catch(function () {
        /* Ein Panel-Fehler darf vorhandene Provider-Daten niemals loeschen. */
        state.xmltv = providerEpg;
    });
}
/* 1.5.214: Ein einziger laufender EPG-Ladevorgang. Vorher starteten nach dem
 * Unlock ZWEI Timer (afterUnlock + loadAll) sowie Tab- und Cache-Pfade
 * parallele Laeufe: zwei Worker, zwei Downloads von 60-100 MB, doppelter
 * Heap - und bei max_connections=1 wurde dabei der laufende Stream gekappt. */
var epgLauf = null;

function loadXmltv() {
    /* Waehrend der Wiedergabe wird nicht geladen; stopPlayback holt es nach. */
    if (state.currentPlayback) {
        anbieterSperre.epgOffen = true;
        return Promise.resolve();
    }
    if (epgLauf) return epgLauf;
    /* Frisch geladen? Dann nicht noch einmal. */
    if (state.xmltvZeit && Date.now() - state.xmltvZeit < 3 * 60 * 1000) {
        nachXmltvGeladen();
        return Promise.resolve();
    }
    var p = primaryProvider() || {};
    var base = (p.server_url || "").replace(/\/+$/, "");
    var ersterVersuch;
    if (base) {
        ersterVersuch = loadXmltvUrl(base + "/xmltv.php?username=" + encodeURIComponent(p.username) + "&password=" + encodeURIComponent(p.password));
    } else {
        ersterVersuch = Promise.resolve();
    }
    /* Nicht nur bei komplett leerem Provider: auch einzelne fehlende Sender
       (VOX, sixx, 3sat, arte, ...) werden aus dem Panel ergaenzt. */
    var kette = ersterVersuch.catch(function () {}).then(function () {
        return ladePanelEpgErgaenzend();
    }).then(function () {
        state.xmltvZeit = Date.now();
        nachXmltvGeladen();
    });
    epgLauf = kette.then(function (r) { epgLauf = null; return r; }, function (e) { epgLauf = null; throw e; });
    return epgLauf;
}

/* Nach jedem EPG-Laden die sichtbaren Listen und das OSD nachziehen. */
function nachXmltvGeladen() {
    try {
        if (!state.tab || state.tab === "live") {
            renderLiveChannels();
        }
        if (state.tab === "epg") {
            renderEpg();
        }
        var osd = document.getElementById("osd");
        if (state.currentView === "view-player" && state.currentPlayback && osd && !osd.classList.contains("hidden")) {
            updateOsdData();
        }
    } catch (e) {}
}

/* Beliebiges XMLTV laden (Provider, Panel oder epg.pw im Demo-Modus). */
function loadXmltvUrl(url) {
    if (typeof Worker === "undefined") return xmltvKlassisch(url);

    var jetzt = Date.now();
    return new Promise(function (resolve, reject) {
        var w = null;
        try { w = new Worker("js/xmltv-worker.js"); } catch (e) { w = null; }
        if (!w) { xmltvKlassisch(url).then(resolve, reject); return; }

        var fertig = false;
        function aufraeumen() { try { w.terminate(); } catch (e) {} }
        var notTimer = setTimeout(function () {
            if (fertig) return;
            fertig = true; aufraeumen();
            /* Worker haengt (alter Kern / kein Thread): synchron nachziehen,
               damit der Nutzer trotzdem EPG bekommt. */
            xmltvKlassisch(url).then(resolve, reject);
        }, 60000);

        w.onmessage = function (ev) {
            if (fertig) return;
            fertig = true;
            clearTimeout(notTimer); aufraeumen();
            var d = ev.data || {};
            if (d.error || !d.byId) { reject(new Error(d.error || "Worker ohne Daten")); return; }
            state.xmltv = xmltvAusWorker(d);
            resolve();
        };
        w.onerror = function () {
            if (fertig) return;
            fertig = true;
            clearTimeout(notTimer); aufraeumen();
            xmltvKlassisch(url).then(resolve, reject);
        };
        w.postMessage({ url: url, von: jetzt - EPG_VON_MS, bis: jetzt + EPG_BIS_MS });
    });
}

/* EPG-Fenster: was wirklich gezeigt wird. Das Raster zeigt -0,5 h..+6 h,
   OSD das laufende Programm. Alles ausserhalb weglassen haelt den Heap
   klein - ein Voll-EPG ueber mehrere Tage erzeugt sonst hunderttausende
   Objekte, die nie jemand sieht. */
var EPG_VON_MS = 6 * 3600000;    /* Vergangenheit */
var EPG_BIS_MS = 30 * 3600000;   /* Zukunft */

function parseXmltv(xml) {
    var byId = {}, byName = {};
    var jetzt = Date.now();
    var von = jetzt - EPG_VON_MS, bis = jetzt + EPG_BIS_MS;
    function behalte(pr) { return (!pr.stop || pr.stop >= von) && pr.start <= bis; }
    var doc = (typeof DOMParser !== "undefined") ? new DOMParser().parseFromString(xml, "text/xml") : null;
    if (!doc || doc.getElementsByTagName("parsererror").length) {
        var progRe = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/g, m;
        while ((m = progRe.exec(xml)) !== null) {
            var attrs = m[1];
            var channel = (attrs.match(/channel="([^"]*)"/) || [])[1];
            var start = parseXmltvTime((attrs.match(/start="([^"]*)"/) || [])[1]);
            var stop = parseXmltvTime((attrs.match(/stop="([^"]*)"/) || [])[1]);
            var title = (m[2].match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] || "";
            if (channel && start > 0) {
                var pr0 = { start: start, stop: stop, title: htmlDecode(title.trim()) };
                if (behalte(pr0)) (byId[channel] = byId[channel] || []).push(pr0);
            }
        }
    } else {
        var progs = doc.getElementsByTagName("programme");
        for (var i = 0; i < progs.length; i++) {
            var el = progs[i];
            var channel = el.getAttribute("channel");
            var start = parseXmltvTime(el.getAttribute("start"));
            var stop = parseXmltvTime(el.getAttribute("stop"));
            var t = el.getElementsByTagName("title")[0];
            var title = t ? t.textContent : "";
            if (channel && start > 0) {
                var pr1 = { start: start, stop: stop, title: title.trim() };
                if (behalte(pr1)) (byId[channel] = byId[channel] || []).push(pr1);
            }
        }
        var chans = doc.getElementsByTagName("channel");
        for (var j = 0; j < chans.length; j++) {
            var id = chans[j].getAttribute("id");
            var dn = chans[j].getElementsByTagName("display-name")[0];
            if (id && dn) byName[normName(dn.textContent)] = id;
        }
        /* Das geparste XML-Dokument ist hier aus der Closure-Pflicht: */
        doc = null;
    }
    Object.keys(byId).forEach(function (k) { byId[k].sort(function (a, b) { return a.start - b.start; }); });
    return { byId: byId, byName: byName, ready: true, geladenUm: Date.now() };
}

function parseXmltvTime(s) {
    if (!s) return 0;
    var core = s.substring(0, 14);
    var tz = 0;
    if (s.indexOf("+") > 8) {
        var o = s.substring(s.lastIndexOf("+") + 1, s.lastIndexOf("+") + 5);
        tz = (parseInt(o.substring(0, 2)) * 3600 + parseInt(o.substring(2, 4)) * 60) * 1000;
    } else if (s.indexOf("-", 8) > 8) {
        var o2 = s.substring(s.lastIndexOf("-") + 1, s.lastIndexOf("-") + 5);
        tz = -(parseInt(o2.substring(0, 2)) * 3600 + parseInt(o2.substring(2, 4)) * 60) * 1000;
    }
    var y = +core.substring(0, 4), mo = +core.substring(4, 6) - 1, d = +core.substring(6, 8);
    var h = +core.substring(8, 10), mi = +core.substring(10, 12), se = +core.substring(12, 14);
    return Date.UTC(y, mo, d, h, mi, se) - tz;
}

function normName(n) {
    return (n || "").toLowerCase()
        .replace(/de\s*-\s*/g, "").replace(/de:/g, "").replace(/de-/g, "")
        .replace(/uhd/g, "").replace(/fhd/g, "").replace(/hd/g, "").replace(/4k/g, "")
        .replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss")
        .replace(/\./g, "").replace(/:/g, "").replace(/\+/g, "").replace(/&/g, "")
        .replace(/\(/g, "").replace(/\)/g, "").replace(/!/g, "").replace(/ /g, "").trim();
}

var EPG_ALIAS = {
    "ard": "daserste",
    "erstes": "daserste",
    "skycinemapremieren": "skycinemapremiere",
    "deluxemusik": "deluxemusic"
};

/* Auch eine vorhandene, aber im Panel ungueltige Provider-ID darf die
   Namenszuordnung nicht blockieren. OSD und Raster nutzen denselben Treffer. */
function epgKanalId(ch) {
    if (!ch || !state.xmltv) return "";
    var id = ch.epg_channel_id;
    if (id && state.xmltv.byId[id] && state.xmltv.byId[id].length) return id;
    var n = normName(ch.name);
    var treffer = state.xmltv.byName[n] || (EPG_ALIAS[n] ? state.xmltv.byName[EPG_ALIAS[n]] : "");
    return treffer || "";
}

function nowNext(ch) {
    var kid = epgKanalId(ch);
    var progs = (kid && state.xmltv) ? state.xmltv.byId[kid] : null;
    if (!progs || progs.length === 0) return null;
    var now = Date.now();
    var cur = null;
    for (var i = 0; i < progs.length; i++) {
        if (progs[i].start <= now) cur = progs[i]; else break;
    }
    if (cur && cur.stop && cur.stop <= now) cur = null;
    var next = null;
    if (cur) {
        for (var j = 0; j < progs.length; j++) if (progs[j].start >= (cur.stop || cur.start)) { next = progs[j]; break; }
    } else {
        for (var k = 0; k < progs.length; k++) if (progs[k].start > now) { next = progs[k]; break; }
    }
    return { now: cur, next: next };
}

/* =====================================================================
 *  Live-TV Rendering
 * ===================================================================== */

/* v1.5.7: Nach der Gruppenauswahl gehoert der Fokus in die SENDERLISTE.
   Vorher baute renderLiveCategories() die Seitenleiste neu, das fokussierte
   Element verschwand, document.activeElement fiel auf BODY — und die
   naechste Pfeiltaste landete ueber ersterFokus() wieder im Tab "Live-TV".
   Genau das hat Smarty als "Cursor springt nach oben" gemeldet. */
function fokusErstenSender() {
    setTimeout(function () {
        var el = document.getElementById("live-channels");
        if (!el) return;
        var a = document.activeElement;
        /* Nicht klauben, wenn der Fokus schon sinnvoll in der Liste steht. */
        if (a && a !== document.body && a.closest && a.closest("#live-channels")) return;
        el.scrollTop = 0;
        if (el.onscroll) { try { el.onscroll(); } catch (e) {} }
        var erstes = el.querySelector(".ch");
        if (erstes) fokusSetzen(erstes);
    }, 0);
}

function renderLiveCategories() {
    var el = document.getElementById("live-categories");
    el.innerHTML = "";
    var prefs = makeCatPrefs("live");
    var all = document.createElement("div");
    all.className = "cat" + (state.selectedLiveCat === null ? " active" : "");
    all.textContent = "Alle Kanäle";
    all.ondblclick = function () { pickCats("live", state.categories); };
    all.onclick = function () {
        state.selectedLiveCat = null;
        renderLiveCategories(); renderLiveChannels();
        fokusErstenSender();
    };
    /* tabIndex: ohne das ist ein <div> fuer das Steuerkreuz unsichtbar.
       webOS springt mit den Pfeiltasten nur zwischen fokussierbaren
       Elementen - die 370 Kategorien waren bis hierher unerreichbar. */
    all.tabIndex = 0;
    el.appendChild(all);
    /* Favoriten als eigener Eintrag ganz oben - nur wenn es welche gibt. */
    var favAnzahl = Object.keys(state.favorites || {}).filter(function (k) { return state.favorites[k]; }).length;
    if (favAnzahl > 0) {
        var favEl = document.createElement("div");
        favEl.className = "cat" + (state.selectedLiveCat === FAV_CAT ? " active" : "");
        favEl.textContent = "★ Favoriten (" + favAnzahl + ")";
        favEl.tabIndex = 0;
        favEl.onclick = function () {
            state.selectedLiveCat = (state.selectedLiveCat === FAV_CAT) ? null : FAV_CAT;
            renderLiveCategories();
            renderLiveChannels();
            fokusErstenSender();
            if (typeof i18nApply === "function" && state.lang) setTimeout(i18nApply, 0);
        };
        el.appendChild(favEl);
    }
    catHinweisZeile(el);
    prefs.applyTo(state.categories).forEach(function (c) {
        var d = document.createElement("div");
        d.className = "cat" + (state.selectedLiveCat === c.category_id ? " active" : "");
        d.setAttribute("data-cat-id", c.category_id);
        d.textContent = prefs.labelOf(c);
        d.onclick = function () {
            if (window.__lpFlag) return;
            state.selectedLiveCat = c.category_id;
            renderLiveCategories(); renderLiveChannels();
            fokusErstenSender();
            if (state.demo) loadDemoEpg();
        };
        d.ondblclick = function (ev) { ev.stopPropagation(); openCatMenu("live", c, 0); };
        d.tabIndex = 0;
        el.appendChild(d);
    });
    if (typeof i18nApply === "function" && state.lang) setTimeout(i18nApply, 0);
}

/* =====================================================================
 *  Senderliste — VIRTUALISIERT (v1.3.0)
 *
 *  Vor v1.3.0 renderte diese Funktion ALLE Sender in den DOM: 8.017 Zeilen
 *  mit je zwei Kindern = ~24.000 Knoten, 103 MB JS-Heap direkt nach dem
 *  Start, und der Hauptthread stand beim Aufbau mehrere Sekunden still.
 *  Genau dasselbe Problem hatte das EPG-Raster schon (9,5 s Blockade) -
 *  die Loesung ist auch hier dieselbe: feste Zeilenhoehe, Behaelter auf
 *  voller Hoehe, Zeilen absolut positioniert und nur der sichtbare Bereich
 *  (+Puffer) liegt wirklich im DOM. Die Daten bleiben in state.visibleChans,
 *  die Vertikal-Navigation laeuft ueber den Index in diesem Array (siehe
 *  navChans), nicht ueber die DOM-Reihenfolge.
 * ===================================================================== */

var CH_ZEILEN_H = 74;   /* muss zu .channellist .ch { height } im CSS passen */

function computeVisibleChannels() {
    var prefs = makeChanPrefs();
    var catPrefs = makeCatPrefs("live");
    var visibleCatIds = catPrefs.applyTo(state.categories).map(function (c) { return c.category_id; });
    var shown = prefs.apply(state.channels);
    shown = shown.filter(function (c) { return !prefs.isHidden(c.stream_id); });
    if (state.selectedLiveCat === FAV_CAT) {
        shown = shown.filter(function (c) { return !!state.favorites[c.stream_id]; });
    } else if (state.selectedLiveCat !== null) {
        shown = shown.filter(function (c) { return c.category_id === state.selectedLiveCat; });
    } else {
        shown = shown.filter(function (c) { return visibleCatIds.indexOf(c.category_id) >= 0; });
    }
    /* Suche: wirkt auf Name UND Kategoriename, damit "Sport" auch die
       Sender der Sport-Gruppen findet. */
    var q = (state.liveQuery || "").trim().toLowerCase();
    if (q) {
        shown = shown.filter(function (c) {
            return (c.name || "").toLowerCase().indexOf(q) >= 0 ||
                   (c.categoryName || "").toLowerCase().indexOf(q) >= 0;
        });
    }
    state.visibleChans = shown;
    var idx = {};
    for (var i = 0; i < shown.length; i++) idx[String(shown[i].stream_id)] = i;
    state.chansIdx = idx;
    return shown;
}

function catHinweisZeile(el) {
    var h = document.createElement("div");
    h.className = "cat-hint";
    h.textContent = "Gruppen verwalten & ausblenden: Einstellungen → Gruppen sortieren & ausblenden";
    el.appendChild(h);
}

function renderLiveChannels() {
    var el = document.getElementById("live-channels");
    var prefs = makeChanPrefs();

    /* Aktiven Sender UND Scrollposition VOR dem Neuaufbau merken: ein
       Neu-Rendern (Menue-Aktion, Suche, Kategoriewechsel) darf den Nutzer
       nicht an den Listenanfang schleudern. */
    var vorherScroll = el.scrollTop;
    var vorherSid = null;
    var a0 = document.activeElement;
    if (a0 && a0.getAttribute && el.contains(a0)) vorherSid = a0.getAttribute("data-ch-id");

    var shown = computeVisibleChannels();
    var cnt = document.getElementById("live-count");
    if (cnt) cnt.textContent = (state.liveQuery || "").trim()
        ? Tk("count.results", { n: shown.length })
        : (state.demo ? Tk("head.demo", { n: shown.length }) : Tk("count.channels", { n: shown.length }));

    el.innerHTML = "";
    var behaelter = document.createElement("div");
    behaelter.className = "chans-virt";
    behaelter.style.height = (shown.length * CH_ZEILEN_H) + "px";
    el.appendChild(behaelter);

    var letzteVon = -2, letzteBis = -2;

    function zeichneBereich() {
        var oben = el.scrollTop;
        var hoehe = el.clientHeight || 800;
        var von = Math.max(0, Math.floor(oben / CH_ZEILEN_H) - 3);
        var bis = Math.min(shown.length, von + Math.ceil(hoehe / CH_ZEILEN_H) + 7);
        if (von === letzteVon && bis === letzteBis) return;
        letzteVon = von; letzteBis = bis;
        var aktivSid = null;
        var a1 = document.activeElement;
        if (a1 && a1.getAttribute) aktivSid = a1.getAttribute("data-ch-id");
        var stueck = [];
        for (var z = von; z < bis; z++) {
            var c = shown[z];
            var nn = nowNext(c);
            var fav = state.favorites[c.stream_id] ? " ★" : "";
            var lock = prefs.isLocked(c.stream_id) ? " 🔒" : "";
            var num = (nummernEin() && c.num) ? c.num + "  " : "";
            var logoHtml = c.stream_icon
                ? '<div class="ch-logo-box"><img class="ch-logo-img" src="' + esc(c.stream_icon) + '" loading="lazy" alt="" onerror="this.parentNode.style.display=\'none\'"></div>'
                : '<div class="ch-logo-box"></div>';
            stueck.push('<div class="ch" tabindex="0" data-ch-id="' + esc(c.stream_id) + '"' +
                ' style="position:absolute;top:' + (z * CH_ZEILEN_H) + 'px;left:0;right:8px">' +
                logoHtml +
                '<div class="ch-body">' +
                '<div class="ch-name">' + esc(num + cleanDisplayTitle(c.name)) + fav + lock + '</div>' +
                '<div class="ch-epg">' + (nn && nn.now ? epgLine(nn.now, nn.next) : (state.demo ? "" : "Keine EPG-Daten")) + '</div></div></div>');
        }
        behaelter.innerHTML = stueck.join("");
        if (aktivSid) {
            var wieder = behaelter.querySelector('.ch[data-ch-id="' + aktivSid + '"]');
            if (wieder) { try { wieder.focus(); } catch (e) {} }
        }
    }

    el.onscroll = zeichneBereich;
    /* EIN Klick-Handler auf der Liste statt tausender Closures einzelner
       Zeilen - spart Speicher und Aufbaukosten. */
    el.onclick = function (ev) {
        var ziel = ev.target;
        while (ziel && ziel !== el && !(ziel.classList && ziel.classList.contains("ch"))) {
            ziel = ziel.parentNode;
        }
        if (!ziel || ziel === el) return;
        var ch2 = state.visibleChans[state.chansIdx[String(ziel.getAttribute("data-ch-id"))]];
        if (ch2) playLive(ch2);
    };
    el.ondblclick = function (ev) {
        var ziel = ev.target;
        while (ziel && ziel !== el && !(ziel.classList && ziel.classList.contains("ch"))) {
            ziel = ziel.parentNode;
        }
        if (!ziel || ziel === el) return;
        ev.stopPropagation();
        var ch2 = state.visibleChans[state.chansIdx[String(ziel.getAttribute("data-ch-id"))]];
        if (ch2) openChanMenu(ch2);
    };
    /* Zap-Prefetch + Vorschau: Fokus ruht kurz auf einem Sender ->
       Playlist anwaermen, nach 900 ms kleines Live-Bild im Vorschaukasten */
    el.onfocusin = function (ev) {
        var ziel = ev.target;
        if (ziel && ziel.classList && ziel.classList.contains("ch")) {
            var sid = ziel.getAttribute("data-ch-id");
            if (sid) {
                zapPrefetch(sid);
                pvPlan(sid);
            }
        } else {
            pvStop();   /* Fokus wandert in Suche/Kategorien: Vorschau zu */
        }
    };

    /* Scrollposition restaurieren, dann zeichnen - und zwar BEVOR
       scrollTop gesetzt wird nichts gerendert, weil onscroll drosselt. */
    el.scrollTop = vorherScroll;
    zeichneBereich();

    if (vorherSid && state.chansIdx[String(vorherSid)] !== undefined) {
        var f = behaelter.querySelector('.ch[data-ch-id="' + vorherSid + '"]');
        if (f) { try { f.focus(); } catch (e) {} }
    }
    if (typeof i18nApply === "function" && state.lang) setTimeout(i18nApply, 0);
}

/* Vertikal-Navigation der Senderliste ueber den Daten-Index - analog
   navEpg(). DOM-basiert wuerde an der Grenze des gerenderten Fensters
   enden, weil weiter entfernte Zeilen gar nicht existieren. */
function navChans(delta) {
    var el = document.getElementById("live-channels");
    var liste = state.visibleChans;
    if (!liste || !liste.length) return false;
    var a = document.activeElement;
    var sid = a && a.getAttribute ? a.getAttribute("data-ch-id") : null;
    var idx = (sid !== null && sid !== undefined && state.chansIdx[String(sid)] !== undefined)
        ? state.chansIdx[String(sid)] : -1;
    if (idx < 0) {
        /* Fokus steht ausserhalb (z.B. Neuaufbau): wieder reinholen. */
        var neu = el.querySelector(".ch");
        if (neu) { fokusSetzen(neu); }
        return true;
    }
    var ziel = idx + delta;
    if (ziel < 0) {
        /* Oberhalb des ersten Senders: Liste nach oben verlassen
           (Suchfeld, sonst Kategorien). */
        var sn = fokusListe("search");
        if (sn.length) { fokusSetzen(sn[0]); return true; }
        var cl = fokusListe("cats");
        if (cl.length) { fokusSetzen(cl[cl.length - 1]); return true; }
        return true;
    }
    if (ziel >= liste.length) return true;   /* unterer Rand: halten */
    var zielTop = ziel * CH_ZEILEN_H;
    var oben = el.scrollTop, hoehe = el.clientHeight || 800;
    if (zielTop < oben) el.scrollTop = zielTop;
    else if (zielTop + CH_ZEILEN_H > oben + hoehe) el.scrollTop = zielTop + CH_ZEILEN_H - hoehe;
    if (el.onscroll) el.onscroll();
    var w = el.querySelector('.ch[data-ch-id="' + liste[ziel].stream_id + '"]');
    if (w) fokusSetzen(w);
    return true;
}

function epgLine(now, next) {
    var s = "";
    if (now) s += '<span class="epg-now">' + hhmm(now.start) + " " + esc(now.title) + '</span>';
    if (next) s += ' <span class="epg-next">' + hhmm(next.start) + " " + esc(next.title) + '</span>';
    return s || "Keine EPG-Daten";
}

function hhmm(epoch) {
    var d = new Date(epoch);
    return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
}

/* =====================================================================
 *  VOD Rendering
 * ===================================================================== */

/* =====================================================================
 *  VOD-Gitter — VIRTUALISIERT (v1.3.0)
 *
 *  renderMovies()/renderSeries() bauten bisher pro Titel ein grid-item -
 *  bei 29.000 Filmen waren das sofort ~90.000 Knoten plus ebenso viele
 *  Closures. Das hat den Tab-Wechsel zu einer Vollblockade gemacht und
 *  tausende Poster-Downloads ausgeloest. Jetzt: nur sichtbare Reihen im
 *  DOM, Klick ueber Delegation, Poster mit loading="lazy".
 *  Die Geometrie liegt in state.gridMeta[scope].
 * ===================================================================== */

state.gridMeta = {};

function gridGeom(el, n) {
    var breite = el.clientWidth || (window.innerWidth - 348);
    var ZELLEN_W = 180;                 /* ~ .grid minmax(160px,1fr) + gap */
    var cols = Math.max(3, Math.floor((breite - 16) / ZELLEN_W));
    var cellW = Math.floor(breite / cols);
    var itemW = cellW - 16;
    var itemH = Math.round(itemW * 1.5) + 52;   /* Poster 2:3 + Titel */
    var cellH = itemH + 16;
    return { cols: cols, cellW: cellW, itemW: itemW, cellH: cellH, rows: Math.ceil(n / cols) };
}

function renderGridVirt(el, daten, scope, itemHtml) {
    /* itemHtml(item, globalIndex) -> string; globalIndex = Position in daten */
    /* VERSTECKTES Grid hat kein Layout - Zellen wuerden 0 px
       hoch gerendert und blieben nach dem Rueckweg fuer immer kollabiert
       (kein Fokus, kein Tap - "auf einem cover keine focus"). Solche
       Runs werden uebersprungen; homeViewsFrisch/activateTab re-rendern
       sobald sichtbar. */
    if (el.clientWidth === 0) { state.gridMeta[scope] = null; el.onscroll = null; return; }
    var meta = gridGeom(el, daten.length);
    state.gridMeta[scope] = meta;
    var vorherScroll = el.scrollTop;
    var vorherGi = null;
    var a0 = document.activeElement;
    if (a0 && a0.getAttribute && el.contains(a0)) vorherGi = a0.getAttribute("data-gi");

    el.innerHTML = "";
    var behaelter = document.createElement("div");
    behaelter.className = "grid-virt";
    behaelter.style.height = (meta.rows * meta.cellH) + "px";
    el.appendChild(behaelter);

    var letzteVon = -2, letzteBis = -2;
    function zeichneBereich() {
        var oben = el.scrollTop;
        var hoehe = el.clientHeight || 700;
        var reiheVon = Math.max(0, Math.floor(oben / meta.cellH) - 1);
        var reiheBis = Math.min(meta.rows, reiheVon + Math.ceil(hoehe / meta.cellH) + 2);
        var von = reiheVon * meta.cols;
        var bis = Math.min(daten.length, reiheBis * meta.cols);
        if (von === letzteVon && bis === letzteBis) return;
        letzteVon = von; letzteBis = bis;
        var aktivGi = null;
        var a1 = document.activeElement;
        if (a1 && a1.getAttribute) aktivGi = a1.getAttribute("data-gi");
        var stueck = [];
        for (var z = von; z < bis; z++) {
            var reihe = Math.floor(z / meta.cols);
            var spalte = z % meta.cols;
            stueck.push('<div class="grid-item" tabindex="0" data-gi="' + z + '"' +
                ' style="position:absolute;top:' + (reihe * meta.cellH) + 'px;left:' + (spalte * meta.cellW + 8) + 'px;width:' + meta.itemW + 'px">' +
                itemHtml(daten[z], z) + '</div>');
        }
        behaelter.innerHTML = stueck.join("");
        if (aktivGi) {
            var wieder = behaelter.querySelector('.grid-item[data-gi="' + aktivGi + '"]');
            if (wieder) { try { wieder.focus(); } catch (e) {} }
        }
    }

    el.onscroll = zeichneBereich;
    el.onclick = function (ev) {
        var ziel = ev.target;
        while (ziel && ziel !== el && !(ziel.classList && ziel.classList.contains("grid-item"))) {
            ziel = ziel.parentNode;
        }
        if (!ziel || ziel === el) return;
        var gi = parseInt(ziel.getAttribute("data-gi"), 10);
        var item = daten[gi];
        if (!item) return;
        if (scope === "movies") openMovieDetail(item); else openSeriesDetail(item);
    };
    el.scrollTop = vorherScroll;
    zeichneBereich();
    if (vorherGi !== null && vorherGi < daten.length) {
        var f = behaelter.querySelector('.grid-item[data-gi="' + vorherGi + '"]');
        if (f) { try { f.focus(); } catch (e) {} }
    }
}

/* 2D-Navigation im Gitter ueber den Daten-Index. Links/rechts in der
   Reihe, hoch/runter um eine Spaltenzahl. Am linken Rand geht es in die
   Kategorie-Spalte, am oberen Rand ins Suchfeld - wie bei den Sendern. */
function navGrid(scope, delta, vertikal) {
    var el = document.getElementById(scope === "movies" ? "movies-grid" : "series-grid");
    var daten = scope === "movies" ? state.visibleMovies : state.visibleSeries;
    if (!daten || !daten.length) return false;
    var meta = state.gridMeta[scope] || gridGeom(el, daten.length);
    var a = document.activeElement;
    var gi = a && a.getAttribute ? parseInt(a.getAttribute("data-gi") || "-1", 10) : -1;
    if (isNaN(gi) || gi < 0) {
        var neu = el.querySelector(".grid-item");
        if (neu) { fokusSetzen(neu); }
        return true;
    }
    var reihe = Math.floor(gi / meta.cols), spalte = gi % meta.cols;
    var ziel = gi;
    if (!vertikal) {
        if (delta < 0 && spalte === 0) {
            /* linker Rand: zur Kategorie-Spalte */
            var cl = fokusListe("vcats");
            if (cl.length) { fokusSetzen(cl[0]); return true; }
            return true;
        }
        ziel = gi + delta;
        if (ziel < 0 || ziel >= daten.length || Math.floor(ziel / meta.cols) !== reihe) return true;
    } else {
        ziel = gi + delta * meta.cols;
        if (ziel < 0) {
            var sn = fokusListe("search");
            if (sn.length) { fokusSetzen(sn[0]); return true; }
            return true;
        }
        if (ziel >= daten.length) return true;
    }
    var zielTop = Math.floor(ziel / meta.cols) * meta.cellH;
    var oben = el.scrollTop, hoehe = el.clientHeight || 700;
    if (zielTop < oben) el.scrollTop = zielTop;
    else if (zielTop + meta.cellH > oben + hoehe) el.scrollTop = zielTop + meta.cellH - hoehe;
    if (el.onscroll) el.onscroll();
    var w = el.querySelector('.grid-item[data-gi="' + ziel + '"]');
    if (w) fokusSetzen(w);
    return true;
}

function renderMovies() {
    var cats = document.getElementById("movies-categories");
    cats.innerHTML = "";
    var all = document.createElement("div");
    all.className = "cat" + (state.selectedMovieCat === null ? " active" : "");
    all.tabIndex = 0;   /* 1.5.7: sonst ist die Kategorie per Steuerkreuz nie fokusierbar */
    all.textContent = "Alle Filme";
    /* 1.5.13: nach dem Klick steht der Fokus im Stream-Raster (so will
       es Smarty: Gruppe markieren -> direkt in den Streams). Render
       ersetzt die Knoten, vorher fiel der Fokus auf den Body. Fallback:
       zurueck auf die gewaehlte Gruppe. */
    function katFokus(id) {
        var zi = fokusListe("grid")[0]
            || (id !== null ? document.querySelector('#movies-categories .cat[data-mcat-id="' + id + '"]') : fokusListe("vcats")[0]);
        if (zi) fokusSetzen(zi);
    }
    all.onclick = function () { state.selectedMovieCat = null; renderMovies(); katFokus(null); };
    cats.appendChild(all);
    var mprefs = makeCatPrefs("movies");
    mprefs.applyTo(state.vodCategories).forEach(function (c) {
        var d = document.createElement("div");
        d.className = "cat" + (state.selectedMovieCat === c.category_id ? " active" : "");
        d.tabIndex = 0;   /* 1.5.7: Fokus-Spieler */
        d.setAttribute("data-mcat-id", c.category_id);
        d.textContent = mprefs.labelOf(c);
        d.onclick = function () { if (window.__lpFlag) return; state.selectedMovieCat = c.category_id; renderMovies(); katFokus(c.category_id); };
        d.ondblclick = function (ev) { ev.stopPropagation(); openCatMenu("movies", c, 0); };
        cats.appendChild(d);
    });
    catHinweisZeile(cats);

    var q = (document.getElementById("movies-search").value || "").toLowerCase();
    var visibleCatIds = mprefs.applyTo(state.vodCategories).map(function (c) { return c.category_id; });
    var shown = vodSortApply("movies", state.vodMovies);
    if (state.selectedMovieCat !== null) shown = shown.filter(function (m) { return m.category_id === state.selectedMovieCat; });
    else shown = shown.filter(function (m) { return visibleCatIds.indexOf(m.category_id) >= 0; });
    if (q) shown = shown.filter(function (m) { return (m.name || "").toLowerCase().indexOf(q) >= 0; });
    state.visibleMovies = shown;

    document.getElementById("movies-count").textContent = shown.length + " Filme";
    renderGridVirt(document.getElementById("movies-grid"), shown, "movies", function (m) {
        var poster = m.stream_icon || m.direct_source || "";
        var rating = m.rating_5based && +m.rating_5based > 0 ? '★ ' + (+m.rating_5based).toFixed(1) : "";
        return '<div class="poster">' + (poster ? '<img src="' + esc(poster) + '" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">' : '<div class="poster-empty">🎬</div>') +
            (rating ? '<span class="rating">' + rating + '</span>' : '') + '</div>' +
            '<div class="grid-title">' + esc(m.name) + '</div>';
    });
}

function renderSeries() {
    var cats = document.getElementById("series-categories");
    cats.innerHTML = "";
    var all = document.createElement("div");
    all.className = "cat" + (state.selectedSeriesCat === null ? " active" : "");
    all.tabIndex = 0;   /* 1.5.7: sonst ist die Kategorie per Steuerkreuz nie fokusierbar */
    all.textContent = "Alle Serien";
    /* 1.5.13: wie movies - nach dem Klick direkt ins Stream-Raster. */
    function katFokus(id) {
        var zi = fokusListe("grid")[0]
            || (id !== null ? document.querySelector('#series-categories .cat[data-scat-id="' + id + '"]') : fokusListe("vcats")[0]);
        if (zi) fokusSetzen(zi);
    }
    all.onclick = function () { state.selectedSeriesCat = null; renderSeries(); katFokus(null); };
    cats.appendChild(all);
    var sprefs = makeCatPrefs("series");
    sprefs.applyTo(state.seriesCategories).forEach(function (c) {
        var d = document.createElement("div");
        d.className = "cat" + (state.selectedSeriesCat === c.category_id ? " active" : "");
        d.tabIndex = 0;   /* 1.5.7: Fokus-Spieler */
        d.setAttribute("data-scat-id", c.category_id);
        d.textContent = sprefs.labelOf(c);
        d.onclick = function () { if (window.__lpFlag) return; state.selectedSeriesCat = c.category_id; renderSeries(); katFokus(c.category_id); };
        d.ondblclick = function (ev) { ev.stopPropagation(); openCatMenu("series", c, 0); };
        cats.appendChild(d);
    });
    catHinweisZeile(cats);

    var q = (document.getElementById("series-search").value || "").toLowerCase();
    var visibleCatIds = sprefs.applyTo(state.seriesCategories).map(function (c) { return c.category_id; });
    var shown = vodSortApply("series", state.seriesShows);
    if (state.selectedSeriesCat !== null) shown = shown.filter(function (s) { return s.category_id === state.selectedSeriesCat; });
    else shown = shown.filter(function (s) { return visibleCatIds.indexOf(s.category_id) >= 0; });
    if (q) shown = shown.filter(function (s) { return (s.name || "").toLowerCase().indexOf(q) >= 0; });
    state.visibleSeries = shown;

    document.getElementById("series-count").textContent = shown.length + " Serien";
    renderGridVirt(document.getElementById("series-grid"), shown, "series", function (s) {
        return '<div class="poster">' + (s.cover ? '<img src="' + esc(s.cover) + '" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">' : '<div class="poster-empty">📺</div>') + '</div>' +
            '<div class="grid-title">' + esc(s.name) + '</div>';
    });
}

/* =====================================================================
 *  Detailseiten
 * ===================================================================== */

function movieYear(m) {
    var mm = (m.name || "").match(/\((\d{4})\)/);
    return mm ? mm[1] : "";
}

/* =====================================================================
 * 1.5.203: Beschreibung und IMDb-Infos ohne QR-Code.
 * Der Anbieter liefert bei den meisten Titeln keinen Plot. Das Panel-Backend
 * (/api/v1/meta/search) holt TMDB auf Deutsch (Standardtext) und OMDb/IMDb
 * (zweite Quelle). Beides wird 7 Tage serverseitig gecacht, hier zusaetzlich
 * pro Titel im localStorage - ein erneutes Oeffnen ist sofort da.
 * ===================================================================== */
var __mdMeta = null, __mdQuelle = "standard", __mdFilm = null;

function metaSauber(t) {
    var s = String(t || "");
    s = s.replace(/\.(mkv|mp4|avi|ts|m2ts)$/i, "");
    s = s.replace(/\[[^\]]*\]/g, " ").replace(/\([^)]*\)/g, " ");
    s = s.replace(/\b(19|20)\d{2}\b/g, " ");
    s = s.replace(/\b\d{3,4}[pi]\b/gi, " ");                                  /* 1080p, 720p, 576i */
    s = s.replace(/\b(4k|uhd|fhd|hd|sd|hevc|avc|x264|x265|h264|h265|hdr|10bit|aac|ac3|eac3|dts|ddp|web|webrip|web-dl|webdl|bluray|bdrip|brrip|hdrip|dvdrip|hdtv|remux|dl|ml|hq|fs|ger|german|deutsch|english|eng|sub|subbed|dub|dubbed|uncut|extended|remastered|retail|proper|repack|multi|internal|sample|cam|ts|complete)\b/gi, " ");
    s = s.replace(/[_\.\+]+/g, " ").replace(/\s{2,}/g, " ");
    return s.replace(/^[\s\-–—,;]+|[\s\-–—,;]+$/g, "");
}

function metaLaden(m, cb) {
    var name = metaSauber(m.name);
    if (!name) { cb(null); return; }
    var jahr = movieYear(m) || "";
    var key = (name.toLowerCase() + "|" + jahr);
    var cache = lsGet("meta_cache", {});
    if (cache[key]) { cb(cache[key]); return; }
    var url = PANEL + "/api/v1/meta/search?title=" + encodeURIComponent(name) +
              (jahr ? "&year=" + encodeURIComponent(jahr) : "");
    httpGetJson(url, {}, 12000).then(function (d) {
        if (!d) { cb(null); return; }
        cache[key] = d;
        var keys = [];
        for (var k in cache) if (cache.hasOwnProperty(k)) keys.push(k);
        if (keys.length > 300) { for (var i = 0; i < keys.length - 300; i++) delete cache[keys[i]]; }
        lsSet("meta_cache", cache);
        cb(d);
    }).catch(function () { cb(null); });
}

/* Zeichnet die Beschreibung fuer die aktuell gewaehlte Quelle. */
function mdZeichnen() {
    var desc = document.getElementById("md-desc");
    if (!desc) return;
    var meta = __mdMeta;
    var t = (meta && meta.tmdb) || {}, o = (meta && meta.omdb) || {};
    var quelle = __mdQuelle;

    if (!meta) {
        desc.textContent = "Beschreibung wird geladen…";
    } else if (quelle === "imdb" && (o.plot || o.imdb_rating)) {
        var kopf = [];
        if (o.imdb_rating && o.imdb_rating !== "N/A") kopf.push("IMDb " + o.imdb_rating + (o.imdb_votes && o.imdb_votes !== "N/A" ? " · " + o.imdb_votes : ""));
        if (o.metascore && o.metascore !== "N/A") kopf.push("Metascore " + o.metascore);
        if (o.rated && o.rated !== "N/A") kopf.push(String(o.rated));
        if (o.runtime && o.runtime !== "N/A") kopf.push(String(o.runtime));
        desc.innerHTML =
            (kopf.length ? '<div class="chips">' + kopf.map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join("") + '</div>' : "") +
            (o.plot ? '<p>' + esc(o.plot) + '</p>' : '<p>IMDb hat zu diesem Titel keinen Text.</p>') +
            (o.director && o.director !== "N/A" ? '<p class="detail-sub">Regie: ' + esc(o.director) + '</p>' : "") +
            (o.actors && o.actors !== "N/A" ? '<p class="detail-sub">Mit: ' + esc(o.actors) + '</p>' : "") +
            (o.awards && o.awards !== "N/A" ? '<p class="detail-sub">' + esc(o.awards) + '</p>' : "");
    } else if (t.overview) {
        desc.innerHTML =
            (t.tagline ? '<div class="tagline">' + esc(t.tagline) + '</div>' : "") +
            '<p>' + esc(t.overview) + '</p>' +
            '<p class="detail-sub">Quelle: TMDB (deutsch)</p>';
    } else if (o.plot) {
        desc.innerHTML = '<p>' + esc(o.plot) + '</p><p class="detail-sub">Quelle: IMDb (OMDb)</p>';
    } else {
        desc.textContent = "Keine Beschreibung zu diesem Titel gefunden.";
    }

    /* Knoepfe markieren, welche Quelle gerade zu sehen ist */
    var bf = document.getElementById("md-fs"), bi = document.getElementById("md-imdb");
    if (bf) bf.style.opacity = (quelle === "standard") ? "1" : ".5";
    if (bi) bi.style.opacity = (quelle === "imdb") ? "1" : ".5";

    /* Info-Chips ergaenzen, wenn der Anbieter keine geliefert hat */
    var box = document.getElementById("md-info");
    if (box && !box.innerHTML.trim()) {
        var teile = [];
        var note = (t.vote_average && +t.vote_average > 0) ? (+t.vote_average).toFixed(1) : (o.imdb_rating && o.imdb_rating !== "N/A" ? o.imdb_rating : "");
        if (note) teile.push('<span class="chip chip-imdb">★ ' + esc(String(note)) + '</span>');
        (t.genres || []).slice(0, 2).forEach(function (g) { teile.push('<span class="chip">' + esc(g) + '</span>'); });
        if (t.runtime) teile.push('<span class="chip">' + Math.floor(t.runtime / 60) + " h " + (t.runtime % 60) + " min</span>");
        else if (o.runtime && o.runtime !== "N/A") teile.push('<span class="chip">' + esc(String(o.runtime)) + '</span>');
        if (teile.length) box.innerHTML = teile.join("");
    }
}

function openMovieDetail(m) {
    show("view-movie-detail");
    var el = document.getElementById("movie-detail");
    __mdMeta = null; __mdQuelle = "standard"; __mdFilm = m;   /* 1.5.203 */
    var resumePos = resumeHolen("vod:movie:" + m.stream_id);   /* 1.5.202: mit Rueckfall auf resume_last */
    var canResume = resumePos > 30000;
    var rating = m.rating_5based && +m.rating_5based > 0 ? '★ ' + (+m.rating_5based).toFixed(1) : "";
    el.innerHTML = '<div class="detail-hero"><img id="hero-img" src="' + esc(m.stream_icon || "") + '" loading="lazy" decoding="async" alt=""><div class="hero-shade"></div></div>' +
        '<div class="detail-panel">' +
        '<button class="btn-ghost" id="md-back">← Zurück</button>' +
        '<div class="detail-title">' + esc(m.name) + '</div>' +
        '<div class="detail-meta">' + [movieYear(m), m.categoryName, rating].filter(Boolean).join(' · ') + '</div>' +
        '<div class="detail-actions">' +
        '<button class="btn-primary" id="md-play">' + (canResume ? '▶ Fortsetzen' : '▶ Abspielen') + '</button>' +
        (canResume ? '<button class="btn-ghost" id="md-restart">↺ Von vorne</button>' : '') +
        '<button class="btn-ghost" id="md-trailer" style="display:none">▶ Trailer</button>' +
        '<button class="btn-ghost" id="md-fs">Beschreibung</button>' +
        '<button class="btn-ghost" id="md-imdb">IMDb</button>' +
        '<button class="btn-ghost" id="md-watch">' + (watchHas("movie", m.stream_id) ? '✓ Gemerkt' : '☆ Merken') + '</button>' +
        '<button class="btn-ghost" id="md-fav">' + (state.favorites["movie:" + m.stream_id] ? '★ Favorit' : '☆ Favorit') + '</button>' +
        '</div>' +
        '<div class="chips" id="md-info"></div>' +
        '<div class="detail-desc" id="md-desc">Beschreibung wird geladen…</div>' +
        '</div>';

    /* 1.5.9: Hero-Ansicht — das Bild liegt voll im Hintergrund, die
       Infos/Knoepfe liegen ueber einem Verlauf darunter (Wunsch des
       Nutzers: "riesen bild ... gefaellt mir ... menu mit den infos
       [drauf] legen"). Initialfokus: Abspielen. */
    setTimeout(function () {
        if (state.currentView === "view-movie-detail") {
            var pf = document.getElementById("md-play");
            if (pf) fokusSetzen(pf);
        }
    }, 130);

    document.getElementById("md-back").onclick = function () { show("view-home"); activateTab("movies"); };
    /* 1.5.15: Fortsetzen mit Rueckfrage (ab gespeicherter Position oder
       von vorne) - und der Positionsschluessel ist "vod:movie:..." wie
       beim Speichern (vorher "movie:..." - Fortsetzen schien zu fehlen). */
    function filmSpiel(wo) {
        playVod(movieUrl(m.stream_id, m.container_extension || "mp4"), m.name, "vod:movie:" + m.stream_id, wo);
        lsSet(profileScope("resume"), state.resume);
    }
    document.getElementById("md-play").onclick = function () {
        if (canResume) {
            frageFortsetzen(m.name, resumePos, function () { filmSpiel(resumePos); }, function () {
                delete state.resume["vod:movie:" + m.stream_id]; lsSet(profileScope("resume"), state.resume); filmSpiel(0);
            });
        } else {
            playVod(movieUrl(m.stream_id, m.container_extension || "mp4"), m.name, "vod:movie:" + m.stream_id, 0);
        }
    };
    if (canResume) document.getElementById("md-restart").onclick = function () {
        delete state.resume["vod:movie:" + m.stream_id]; lsSet(profileScope("resume"), state.resume);
        playVod(movieUrl(m.stream_id, m.container_extension || "mp4"), m.name, "vod:movie:" + m.stream_id, 0);
    };
    /* 1.5.203: Quelle umschalten statt QR-Code. Standard = Beschreibung
       (TMDB, deutsch), IMDb = OMDb-Text mit Note, Metascore, Regie, Cast. */
    document.getElementById("md-fs").onclick = function () {
        __mdQuelle = "standard"; mdZeichnen();
    };
    document.getElementById("md-imdb").onclick = function () {
        __mdQuelle = "imdb"; mdZeichnen();
    };
    document.getElementById("md-watch").onclick = function () {
        watchToggle("movie", m);
        this.textContent = watchHas("movie", m.stream_id) ? '✓ Gemerkt' : '☆ Merken';
    };
    document.getElementById("md-trailer").onclick = function () {
        openTrailer(this.getAttribute("data-yt") || m.trailer, "movies");
    };
    document.getElementById("md-fav").onclick = function () {
        var k = "movie:" + m.stream_id;
        state.favorites[k] = !state.favorites[k];
        lsSet(profileScope("fav"), state.favorites);
        openMovieDetail(m);
    };

    /* IMDb-/Trailer-Zusatzinfos aus der Provider-Quelle (get_vod_info) -
       abschaltbar in den Einstellungen */
    if (lsGet("imdbinfo", "ein") === "ein") {
        (function () {
            var p2 = primaryProvider();
            xtream(p2, "get_vod_info", { stream_id: m.stream_id }).then(function (antw) {
                var box = document.getElementById("md-info");
                var trailerKopf = document.getElementById("md-trailer");
                var info = antw && antw.info ? antw.info : (antw && antw.movie_data ? antw.movie_data : null);
                if (!box) return;
                if (!info) { box.innerHTML = ""; return; }
                var teile = [];
                if (info.rating && +info.rating > 0) teile.push('<span class="chip chip-imdb">IMDb ' + esc(String(info.rating)) + '</span>');
                if (info.genre) teile.push('<span class="chip">' + esc(String(info.genre).split(",")[0]) + '</span>');
                if (info.releasedate && info.releasedate !== "n/a") teile.push('<span class="chip">' + esc(info.releasedate) + '</span>');
                else if (info.year) teile.push('<span class="chip">' + esc(info.year) + '</span>');
                if (info.duration) {
                    var dM = parseInt(info.duration, 10);
                    if (dM > 0) teile.push('<span class="chip">' + Math.floor(dM / 60) + " h " + (dM % 60) + " min</span>");
                }
                box.innerHTML = teile.join("");
                var yt = info.youtube_trailer;
                if (yt && trailerKopf) {
                    trailerKopf.style.display = "";
                    trailerKopf.setAttribute("data-yt", yt);
                }
                /* get_vod_info liefert oft auch die echte Handlung */
                var desc = document.getElementById("md-desc");
                if (desc && info.movie_plot && !desc.dataset.filled) {
                    desc.innerHTML = '<p>' + esc(String(info.movie_plot)) + '</p>';
                    desc.dataset.filled = "1";
                }
            }).catch(function () {});
        })();
    }

    /* 1.5.203: Beschreibung immer holen - vom Anbieter kommt sie meist nicht.
       TMDB (deutsch) ist der Standardtext, IMDb/OMDb die zweite Quelle. */
    metaLaden(m, function (d) {
        if (!__mdFilm || __mdFilm.stream_id !== m.stream_id) return;   /* Detail schon gewechselt */
        __mdMeta = d;
        mdZeichnen();
        try {
            if (d && d.tmdb && d.tmdb.backdrop_path) {
                var hero = document.getElementById("hero-img");
                if (hero && !hero.getAttribute("data-meta")) {
                    hero.src = "https://image.tmdb.org/t/p/w1280" + d.tmdb.backdrop_path;
                    hero.setAttribute("data-meta", "1");
                }
            }
            if (d && d.tmdb && d.tmdb.imdb_id) {
                var ib = document.getElementById("md-imdb");
                if (ib) ib.setAttribute("data-imdb-id", d.tmdb.imdb_id);
            }
        } catch (eMeta) {}
    });
}

function openSeriesDetail(serie) {
    show("view-series-detail");
    var el = document.getElementById("series-detail");
    el.innerHTML = '<div class="detail-layout">' +
        '<div class="detail-poster">' + (serie.cover ? '<img src="' + esc(serie.cover) + '" loading="lazy" decoding="async">' : '<div class="poster-empty">📺</div>') + '</div>' +
        '<div class="detail-info">' +
        '<button class="btn-ghost" id="sd-back">← Zurück</button>' +
        '<div class="detail-title">' + esc(serie.name) + '</div>' +
        (serie.genre ? '<div class="detail-meta">' + esc(serie.genre) + (serie.rating_5based && +serie.rating_5based > 0 ? ' · ★ ' + (+serie.rating_5based).toFixed(1) : '') + '</div>' : '') +
        (serie.plot ? '<div class="detail-desc"><p>' + esc(serie.plot) + '</p></div>' : '') +
        '<div class="detail-actions">' +
        '<button class="btn-ghost" id="sd-watch">' + (watchHas("series", serie.series_id) ? '✓ Gemerkt' : '☆ Merken') + '</button>' +
        '<span class="watch-sub" id="sd-watch-hint"></span>' +
        '</div>' +
        '<div id="sd-seasons" class="seasons"></div>' +
        '</div></div>';

    document.getElementById("sd-back").onclick = function () { show("view-home"); activateTab("series"); };
    document.getElementById("sd-watch").onclick = function () {
        var dran = watchToggle("series", serie);
        this.textContent = dran ? '✓ Gemerkt' : '☆ Merken';
        var hint = document.getElementById("sd-watch-hint");
        if (hint) hint.textContent = dran ? "Jetzt im Tab Merken" : "";
    };

    var p = primaryProvider();
    var infos = (serie.__jf || lineSerieZu(serie))
        ? episodenBeiderQuellen(serie)
        : xtream(p, "get_series_info", { series_id: serie.series_id });
    infos.then(function (info) {
        var episodes = (info && info.episodes) || {};
        if (info && info.ergaenzt) {
            var h = document.getElementById("sd-watch-hint");
            if (h) h.textContent = "+" + info.ergaenzt + " Folge(n) aus der TV-Line";
        }
        var seasonKeys = Object.keys(episodes).sort(function (a, b) { return (parseInt(a) || 0) - (parseInt(b) || 0); });
        var box = document.getElementById("sd-seasons");
        box.innerHTML = "";
        seasonKeys.forEach(function (sk) {
            var season = document.createElement("div");
            season.className = "season";
            var eps = (episodes[sk] || []).sort(function (a, b) { return (parseInt(a.episode_num) || 999) - (parseInt(b.episode_num) || 999); });
            season.innerHTML = '<div class="season-title"><span>Staffel ' + sk + '</span>' +
                '<button class="btn-primary small season-play">▶ Staffel abspielen</button></div>';
            eps.forEach(function (ep) {
                var row = document.createElement("div");
                row.className = "episode";
                row.tabIndex = 0;   /* 1.5.9: Episoden per Steuerkreuz */
                row.innerHTML = '<span class="ep-num">S' + sk + 'E' + (ep.episode_num || "-") + '</span>' +
                    '<span class="ep-title">' + esc(ep.title || ("Episode " + ep.episode_num)) + '</span>' +
                    (ep.__xt ? '<span class="ep-src">IPTV</span>' : '') + '<span class="ep-play">▶</span>';
                row.onclick = function () {
                    /* 1.5.210: Direkter Episoden-Klick fragte die Resume-
                       Position nie ab - nach einem Absturz ging alles von
                       vorne los. Jetzt wie im Queue-Pfad: fragen. */
                    var ext = ep.container_extension || "mp4";
                    var rkey = "vod:series:" + ep.id;
                    var rtitel = serie.name + " S" + sk + "E" + ep.episode_num;
                    var los = function (pos) { playVod(seriesUrl(ep.id, ext), rtitel, rkey, pos); };
                    var alt = resumeHolen(rkey);
                    if (alt > 30000) {
                        frageFortsetzen(rtitel, alt, function () { los(alt); }, function () {
                            delete state.resume[rkey]; lsSet(profileScope("resume"), state.resume);
                            los(0);
                        });
                    } else los(0);
                };
                season.appendChild(row);
            });
            var sb = season.querySelector(".season-play");
            if (sb) sb.onclick = function () { startSeason(serie, sk, eps); };
            box.appendChild(season);
        });
    }).catch(function () {
        document.getElementById("sd-seasons").innerHTML = '<div class="msg error">Episoden konnten nicht geladen werden.</div>';
    });
}

/* =====================================================================
 *  EPG-Grid
 * ===================================================================== */

function renderEpg() {
    var el = document.getElementById("epg-grid");
    var now = Date.now();
    var dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
    var dayEnd = dayStart.getTime() + 24 * 3600 * 1000;
    document.getElementById("epg-date").textContent = new Date(now).toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "long" });

    if (!state.xmltv || !state.xmltv.ready) {
        el.innerHTML = '<div class="epg-empty">EPG-Daten werden geladen…</div>';
        return;
    }

    /* 6-Stunden-Fenster ab jetzt (wie Desktop 2.0.0), in halben Stunden
       gerastert, damit die Zeitachse lesbar bleibt. */
    var PX_PER_HOUR = 220;
    var FENSTER_H = 6;
    var jetztD = new Date(now);
    var startSlot = new Date(now);
    startSlot.setMinutes(jetztD.getMinutes() < 30 ? 0 : 30, 0, 0);
    var fensterStart = startSlot.getTime() - 30 * 60000;
    var fensterEnde = fensterStart + FENSTER_H * 3600000;

    var html = '<div class="epg-timebar" style="width:' + (FENSTER_H * PX_PER_HOUR) + 'px">';
    for (var h = 0; h < FENSTER_H; h++) {
        var t = new Date(fensterStart + h * 3600000);
        html += '<span style="width:' + PX_PER_HOUR + 'px">' +
            ("0" + t.getHours()).slice(-2) + ':' + ("0" + t.getMinutes()).slice(-2) + '</span>';
    }
    html += '</div>';

    var epgPrefs = makeChanPrefs();
    /* Nur Sender aus den SICHTBAREN Kategorien und nur solche, die im
       Fenster wirklich Programme haben. Vorher rendete das Raster alle
       8017 Sender: 6079 davon ohne jede EPG-Zuordnung ergaben leere
       Zeilen, das Ergebnis war 513.148 px hoch. */
    var epgVisCats = makeCatPrefs("live").applyTo(state.categories).map(function (c) { return c.category_id; });

    /* Sender-Map einmal bauen. Der alte Klick-Handler suchte bei JEDEM
       Klick linear durch alle 8017 Sender - bei 11.967 Sendungsbloecken. */
    if (!state.streamMap || state.streamMap.__n !== state.channels.length) {
        var m = { __n: state.channels.length };
        for (var si = 0; si < state.channels.length; si++) {
            m[String(state.channels[si].stream_id)] = state.channels[si];
        }
        state.streamMap = m;
    }

    /* Virtualisiert: im DOM stehen nur die sichtbaren Zeilen.
       Zwei Messungen am Geraet haben das entschieden:
       - ein einziges innerHTML mit 11.967 Bloecken blockierte 9,5 s
       - Haeppchen per setTimeout kamen nicht voran (68 Zeilen nach 6 s),
         weil webOS setTimeout drosselt
       Bei 1950 Zeilen x 64 px sind nur ~14 gleichzeitig sichtbar. Also
       wird die Senderliste nur VORBEREITET (billig) und beim Scrollen und
       Fokussieren werden die sichtbaren Zeilen gebaut. */
    el.innerHTML = "";
    var kopf = document.createElement("div");
    kopf.className = "epg-timebar-wrap";
    kopf.innerHTML = html;
    el.appendChild(kopf);

    var behaelter = document.createElement("div");
    behaelter.className = "epg-rows";
    el.appendChild(behaelter);

    var ZEILEN_H = 64;
    var sichtbare = [];
    for (var ci = 0; ci < state.channels.length; ci++) {
        var ch = state.channels[ci];
        if (epgPrefs.isHidden(ch.stream_id)) continue;
        if (epgVisCats.indexOf(ch.category_id) < 0) continue;
        var progs = (state.xmltv.byId[ch.epg_channel_id] || []);
        if (progs.length === 0 && !ch.epg_channel_id) {
            var bid = state.xmltv.byName[normName(ch.name)];
            if (bid) progs = state.xmltv.byId[bid] || [];
        }
        var eintraege = [];
        for (var pi2 = 0; pi2 < progs.length; pi2++) {
            var pr = progs[pi2];
            if (pr.stop <= fensterStart || pr.start >= fensterEnde) continue;
            eintraege.push(pr);
        }
        if (eintraege.length === 0) continue;
        sichtbare.push({ ch: ch, progs: eintraege });
    }

    state.epgRows = sichtbare;      /* fuer navEpg() */
    var zaehler = document.getElementById("epg-count");
    if (zaehler) zaehler.textContent = sichtbare.length + " Sender mit Programm";
    behaelter.style.height = (sichtbare.length * ZEILEN_H) + "px";

    var letzteVon = -1, letzteBis = -1;

    function zeileHtml(eintrag, index) {
        var ch = eintrag.ch;
        var teile = [];
        for (var k = 0; k < eintrag.progs.length; k++) {
            var pr = eintrag.progs[k];
            var von = Math.max(pr.start, fensterStart), bis = Math.min(pr.stop, fensterEnde);
            var offset = (von - fensterStart) / 3600000 * PX_PER_HOUR;
            var dur = Math.max(40, (bis - von) / 3600000 * PX_PER_HOUR);
            var isNow = pr.start <= now && pr.stop > now;
            teile.push('<div class="epg-prog' + (isNow ? " now" : "") + '" tabindex="0"' +
                ' data-sid="' + esc(ch.stream_id) + '" data-pi="' + (ch.__pi || 0) + '"' +
                ' style="left:' + offset + 'px;width:' + dur + 'px">' +
                '<div class="epg-prog-time">' + hhmm(pr.start) + '&ndash;' + hhmm(pr.stop) + '</div>' +
                '<div class="epg-prog-title">' + esc(pr.title) + '</div></div>');
        }
        return '<div class="epg-row" style="position:absolute;top:' + (index * ZEILEN_H) + 'px;left:0;right:0">' +
            '<div class="epg-chan">' + esc(ch.name) + '</div><div class="epg-progs">' + teile.join("") + '</div></div>';
    }

    function zeichneBereich() {
        var oben = el.scrollTop;
        var hoehe = el.clientHeight || 900;
        var von = Math.max(0, Math.floor(oben / ZEILEN_H) - 3);
        var bis = Math.min(sichtbare.length, von + Math.ceil(hoehe / ZEILEN_H) + 7);
        if (von === letzteVon && bis === letzteBis) return;
        letzteVon = von; letzteBis = bis;
        /* WICHTIG: die Position des Fokus VOR dem innerHTML merken. Wird
           eine Sendung fokussiert, scrollt der Browser sie in den Blick -
           das feuert scroll, ruft zeichneBereich() und innerHTML zerstoert
           genau das Element, das gerade den Fokus bekommen hat. Danach war
           activeElement BODY und die Fernbedienung lief wieder in die Tabs.
           Mit gemerktem sid wird derselbe Block nach dem Neuaufbau erneut
           fokussiert, ohne erneutes Scrollen. */
        var aktivSid = null;
        var a0 = document.activeElement;
        if (a0 && a0.getAttribute) aktivSid = a0.getAttribute("data-sid");
        var stueck = [];
        for (var z = von; z < bis; z++) stueck.push(zeileHtml(sichtbare[z], z));
        behaelter.innerHTML = stueck.join("");
        if (aktivSid) {
            var wieder = behaelter.querySelector('.epg-prog[data-sid="' + aktivSid + '"]');
            if (wieder) { try { wieder.focus(); } catch (e) {} }
        }
    }

    el.onscroll = function () { zeichneBereich(); };
    zeichneBereich();

    /* Ein Handler fuer alle Sendungen statt 11.967 einzelner. */
    el.onclick = function (ev) {
        var ziel = ev.target;
        while (ziel && ziel !== el && !(ziel.classList && ziel.classList.contains("epg-prog"))) {
            ziel = ziel.parentNode;
        }
        if (!ziel || ziel === el) return;
        var sid = ziel.getAttribute("data-sid");
        var ch2 = state.streamMap ? state.streamMap[String(sid)] : null;
        if (ch2) playLive(ch2);
    };

    /* Bildlauf auf die laufende Stunde, damit man nicht suchen muss. */
    var scroller = el.parentElement;
    if (scroller) {
        try { scroller.scrollLeft = Math.max(0, ((now - fensterStart) / 3600000) * PX_PER_HOUR - 260); } catch (e) {}
    }
}

/* =====================================================================
 *  Wiedergabe
 * ===================================================================== */

function playLive(ch) {
    pvStop();
    var prefs = makeChanPrefs();
    if (prefs.isLocked(ch.stream_id)) {
        var needPin = !!(lsGet("pin_hash", null)) && lsGet("pin_enabled", false);
        if (needPin) {
            requestPin(ch, function (ok) { if (ok) playLiveNoGate(ch); });
            return;
        }
        document.getElementById("menu-title").textContent = "🔒 FSK-Sperre";
        var nb = document.getElementById("menu-body");
        nb.innerHTML = '<div class="menu-note">Dieser Kanal ist per FSK-Sperre gesperrt (PIN nicht festgelegt — in den Einstellungen PIN setzen, um die Sperre zu aktivieren).</div>';
        document.getElementById("menu-overlay").classList.remove("hidden");
        return;
    }
    playLiveNoGate(ch);
}

function playLiveNoGate(ch) {
    zapPrefetchAbort();   /* laufenden Warm-Up-Request sauber schliessen */
    state.currentPlayback = { url: (ch.__demoUrl || liveUrl(ch.stream_id, ch.__pi || 0)), title: ch.name, kind: "live", channelId: ch.stream_id, channel: ch };
    startPlayback();
    markWatched(ch.stream_id);
}

function requestPin(ch, cb) {
    document.getElementById("menu-title").textContent = "🔒 " + (ch.name || "Kanal") + " — FSK-Sperre";
    var nb = document.getElementById("menu-body");
    nb.innerHTML = '<div class="menu-note">Bitte PIN eingeben:</div>';
    var row = document.createElement("div");
    row.className = "menu-row";
    var inp = document.createElement("input");
    inp.type = "password";
    inp.inputMode = "numeric";
    inp.autocomplete = "off";
    inp.className = "menu-input";
    inp.placeholder = "PIN…";
    var errEl = document.createElement("div");
    errEl.className = "menu-note err";
    errEl.textContent = "";
    var go = menuButton("Entsperren", "gold", function () {
        verifyPin(inp.value || "", function (ok) {
            if (ok) { closeMenu(); cb(true); }
            else { errEl.textContent = "Falsche PIN"; inp.value = ""; }
        });
    });
    var cancel = menuButton("Abbrechen", "", function () { closeMenu(); cb(false); });
    row.appendChild(inp);
    row.appendChild(go);
    row.appendChild(cancel);
    nb.appendChild(row);
    nb.appendChild(errEl);
    document.getElementById("menu-overlay").classList.remove("hidden");
    try { inp.focus(); } catch (e) {}
}

function playVod(url, title, key, startPosMs) {
    /* 1.5.214: Vorschau und Warmlauf beenden - beide oeffnen eine zweite
       Verbindung zum Anbieter (max_connections=1) und kappten den Film. */
    try { zapPrefetchAbort(); } catch (eZA) {}
    try { pvStop(); } catch (ePV) {}
    /* 1.5.213: Brotpfaden - jede kritische Stufe der Wiedergabe meldet
       sofort (telNow), weil der native Crash die Batch-Queue mitreisst.
       Die letzte Zeile vor dem Aus im Access-Log = die Todesstelle. */
    try { telNow("VOD-OK " + key + " start@" + Math.round((startPosMs || 0) / 1000) + "s"); } catch (e) {}
    state.currentPlayback = { url: url, title: title, kind: "vod", channelId: key, startPosMs: startPosMs || 0 };
    startPlayback();
    markWatched(key);
}

/* Puffer/Cache (Paritaet zu Desktop AppSettings.cacheSeconds: Standard 3 s,
   0 = Automatik). Auf einem Fernseher entscheidet der Puffer zwischen
   ruhigem Bild und Ruckeln — deshalb einstellbar statt fest verdrahtet. */
function cacheSeconds() {
    var v = lsGet("cache_seconds", "3");
    if (v === "auto" || v === 0 || v === "0" || v === null) return 0;
    var n = parseInt(v, 10);
    if (isNaN(n)) return 3;
    return Math.max(0, Math.min(60, n));
}

function hlsConfig(kind) {
    var cs = cacheSeconds();
    /* Der Fernseher hat rund 500 MB nutzbar (frei+cache) und der JS-Heap
       endet bei 747 MB - die hls.js-Werkseinstellung (60 MB maxBufferSize,
       30 s Puffer) plus App-Heap plus DOM uebersteigt das schnell. Kleiner
       dimensionieren; der Puffer-Knopf in den Einstellungen skaliert.
       WICHTIG: maxBufferLength/maxMaxBufferLength duerfen hier nur EINMAL
       vorkommen - das Objektliteral hatte beide Keys doppelt, der zweite
       Wert (12/30) hat die Einstellung still ueberschrieben. */
    return {
        enableWorker: true,
        lowLatencyMode: false,
        /* Ruckeln zuerst an der Qualitaet abfangen statt am Bild: wenn die
           Dekodier-FPS einbricht, steuert hls.js selbst auf eine leichtere
           Stufe herunter - auf dem 2021er-TV ist das der Unterschied
           zwischen 'laeuft' und 'klebt'. */
        capLevelOnFPS: true,
        backBufferLength: 10,                       /* Live braucht keinen Rueckpuffer */
        maxBufferSize: (cs > 0 ? Math.max(12, cs * 4) : 40) * 1000 * 1000,
        maxBufferLength: cs > 0 ? Math.max(6, Math.round(cs * 1.5)) : 20,
        maxMaxBufferLength: cs > 0 ? Math.max(12, cs * 3) : 40,
        /* Der Panel-Server liefert eine WACHSENDE Playlist, deren
           MEDIA-SEQUENCE immer 0 bleibt. hls.js haelt das fuer eine
           Event-Playlist und spielt ab Segment 0 - dessen Hash ist aber
           laengst abgelaufen (403). Deshalb: nur ein Segment Abstand zum
           Live-Ende, und startPosition:-1 springt sofort dorthin (siehe
           startPlayback). */
        /* Puffer gegen Hakeligkeit: 3 statt 1 Segment Abstand zum Live-Rand,
           damit hls.js nicht bei jeder Netz-Schwankung sofort in Rebuffer faellt. */
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 6,
        /* Schneller ans Bild: Manifest/Level schneller aufgeben und frueher
           neu versuchen, statt bis zu 20 s auf Default-Timeouts zu warten. */
        manifestLoadingTimeOut: 8000,
        manifestLoadingMaxRetry: 2,
        manifestLoadingRetryDelay: 400,
        levelLoadingTimeOut: 8000,
        levelLoadingMaxRetry: 3,
        levelLoadingRetryDelay: 500,
        fragLoadingTimeOut: 15000,
        fragLoadingMaxRetry: 4,
        fragLoadingRetryDelay: 500
    };
}

/* ---------------------------------------------------------------------
 *  Stillstands-Waechter (Paritaet zu Android RobustLivePlayer und dem
 *  Desktop-Player, dort 3 s).
 *
 *  Bei einem haengenden Stream kommt KEIN Player-Fehler — der Decoder
 *  steht einfach, das Bild friert ein. Ohne diesen Waechter bleibt das so,
 *  bis der Nutzer den Sender wechselt. Der Waechter prueft im Sekundentakt,
 *  ob die Wiedergabeposition weiterlaeuft.
 * ------------------------------------------------------------------- */

function startWatchdog() {
    stopWatchdog();
    state.wd.active = true;
    state.wd.lastPos = -1;
    state.wd.stillMs = 0;
    state.wd.startedAt = Date.now();
    state.wd.timer = setInterval(wdTick, 1000);
}

function stopWatchdog() {
    state.wd.active = false;
    if (state.wd.timer) { clearInterval(state.wd.timer); state.wd.timer = null; }
}

function wdTick() {
    var cb = state.currentPlayback;
    if (!state.wd.active || !cb || cb.kind !== "live") { stopWatchdog(); return; }
    var video = document.getElementById("video");
    if (!video || video.paused || video.ended) { state.wd.stillMs = 0; return; }
    /* Anlaufphase: der Puffer muss sich erst fuellen. */
    if (Date.now() - state.wd.startedAt < 15000) { state.wd.lastPos = video.currentTime; return; }

    var pos = video.currentTime;
    if (pos === state.wd.lastPos && pos > 0) {
        state.wd.stillMs += 1000;
        if (state.wd.stillMs >= 3000) {
            state.wd.stillMs = 0;
            wdReconnect();
        }
    } else {
        state.wd.stillMs = 0;
        state.wd.lastPos = pos;
    }
}

function wdReconnect() {
    var cb = state.currentPlayback;
    if (!cb) return;
    /* 1.5.214: Reconnect begrenzen. Vorher zaehlte der Watchdog nur, begrenzte
       aber nie: ein toter Sender erzeugte alle ~18 s ein neues Hls-Objekt
       samt Worker, Manifest und Puffer - endlos, bis der Heap zerrissen war.
       Jetzt: Backoff (3 s, 6 s, 12 s, ...) und nach 8 Versuchen Schluss mit
       Klartext-Hinweis statt Endlosschleife. */
    state.wd.reconnects++;
    if (state.wd.reconnects > 8) {
        try { telNow("LIVE-AUS " + cb.channelId + " (" + state.wd.reconnects + " Reconnects)"); } catch (eT) {}
        stopWatchdog();
        try { showOsd(6000); } catch (eO) {}
        var os = document.getElementById("osd-epg");
        if (os) os.textContent = "Sender antwortet nicht - bitte anderen waehlen";
        return;
    }
    /* Wartezeit: die Anlaufzeit (15 s) waechst mit jedem Fehlversuch. */
    state.wd.startedAt = Date.now() + Math.min(12, Math.pow(2, state.wd.reconnects - 1)) * 1000;
    var video = document.getElementById("video");
    if (state.hls) {
        try { state.hls.destroy(); } catch (e) {}
        state.hls = null;
    }
    if (state.engine === "native") {
        /* Native Pipeline: Quelle neu setzen, LG-UMS baut sie frisch auf. */
        video.pause();
        video.removeAttribute("src");
        try { video.load(); } catch (e) {}
        video.src = cb.url;
        var p = video.play(); if (p && p.catch) p.catch(function () {});
        return;
    }
    var cfg = hlsConfig(cb.kind);
    cfg.startPosition = -1;                 /* sofort ans Live-Ende */
    var hls = new Hls(cfg);
    state.hls = hls;
    hls.loadSource(cb.url);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, function () {
        try { hls.startLoad(-1); } catch (e) {}
        video.play().catch(function () {});
    });
    hls.on(Hls.Events.ERROR, function (evt, data) {
        if (data && data.fatal && cb.kind === "live") {
            try { data.type === Hls.ErrorTypes.NETWORK_ERROR ? hls.startLoad(-1) : hls.recoverMediaError(); } catch (e) {}
        }
    });
}

/* =====================================================================
 *  Wiedergabe-Pipeline (v1.4.0) — NATIV zuerst, hls.js als Fallback
 *
 *  SIPTV-Analyse (Homebrew-IPK siptv_3.0.3): die spielen HLS direkt im
 *  <video>-Element. webOS 6.5 packt HLS nativ (LG-UMS-Pipeline in
 *  Hardware). Auf diesem Fernseher bedeutet das, gemessen: Bild nach
 *  ~1,3 s statt ~4,8 s, kein JS-Transmuxing -> kein CPU-Druck -> kein
 *  Ruckeln, Heap bleibt flach.
 *  hls.js bleibt als Fallback, falls eine Playlist nativ scheitert.
 * ===================================================================== */

function kannNativHls() {
    try {
        var v = document.createElement("video");
        return !!(v.canPlayType("application/vnd.apple.mpegurl") || v.canPlayType("application/x-mpegURL"));
    } catch (e) { return false; }
}

/* ---------------------------------------------------------------------
 *  1.5.214: ZENTRALE MEDIEN-LISTENER-VERWALTUNG
 *
 *  Der <video>-Knoten lebt die ganze App ueber (index.html). Bisher haengte
 *  jeder Start neue once:true-Handler an - und "once" entfernt einen Handler
 *  NUR, wenn das Ereignis feuert. Bei einer toten MKV (kein loadedmetadata,
 *  Fehler statt playing) feuerte nie etwas: die Handler stapelten sich, und
 *  beim naechsten Titel seekte der alte doSeek-Closure auf die Position des
 *  VORHERIGEN Titels. Jetzt laeuft alles ueber eine Liste, die bei jedem
 *  Start und bei stopPlayback komplett abgeraeumt wird.
 * ------------------------------------------------------------------- */
function vidAn(typ, fn) {
    var video = document.getElementById("video");
    if (!video) return;
    if (!state.vidL) state.vidL = [];
    video.addEventListener(typ, fn);
    state.vidL.push({ typ: typ, fn: fn });
}

function vidListenerRaum() {
    var video = document.getElementById("video");
    if (state.vidL && video) {
        state.vidL.forEach(function (e) {
            try { video.removeEventListener(e.typ, e.fn); } catch (x) {}
        });
    }
    state.vidL = [];
    if (state.vidIv) { clearInterval(state.vidIv); state.vidIv = null; }
    if (video) {
        /* 1.5.214: Handler-Reste aus dem VOD-Zweig. Ohne das schrieb onpause
           nach dem Wechsel zu Live die Live-Position als Resume des alten
           Films und loeschte dessen Eintrag bei onended. */
        video.ontimeupdate = null;
        video.onpause = null;
        video.onended = null;
        video.onerror = null;
    }
}

function playNativ(url, cb, video, aufHls) {
    state.engine = "native";
    video.src = url;
    try { telNow("VOD-SRC " + cb.channelId + " " + (cb.kind || "")); } catch (e) {}
    vidAn("loadedmetadata", function () {
        if (state.currentPlayback !== cb) return;
        try { telNow("VOD-META " + cb.channelId + " dur=" + Math.round(video.duration) + "s rs=" + video.readyState); } catch (e) {}
    });
    vidAn("playing", function () {
        if (state.currentPlayback !== cb) return;
        try { telNow("VOD-PLAY " + cb.channelId + " pos=" + Math.round(video.currentTime) + "s"); } catch (e) {}
    });
    try { video.load && video.load(); } catch (e) {}
    var p = video.play(); if (p && p.catch) p.catch(function () {});
    if (!aufHls) return;
    /* Wenn nativ in 12 s kein Bild kommt oder ein Fehler auftaucht,
       steigen wir auf hls.js um - einmal pro Wiedergabe. */
    var erledigt = false;
    var t0 = Date.now();
    function wechsel() {
        if (erledigt) return;
        erledigt = true;
        /* 1.5.214: Nach dem Verlassen des Players darf hier kein Geister-
           Stream mehr starten. Der 12-s-Timer feuerte bisher weiter und
           oeffnete eine zweite Verbindung - bei max_connections=1 kappte
           das den naechsten Stream. */
        if (state.currentPlayback !== cb || state.currentView !== "view-player") return;
        video.pause();
        video.removeAttribute("src");
        try { video.load(); } catch (e) {}
        aufHls();
    }
    function fehlerFuer() { if (!erledigt && video.readyState < 2) wechsel(); }
    vidAn("error", fehlerFuer);
    state.vidIv = setInterval(function () {
        if (erledigt || state.currentPlayback !== cb) { clearInterval(state.vidIv); state.vidIv = null; return; }
        if (video.readyState >= 2 || video.currentTime > 0.05) {
            /* nativ laeuft - Fallback bleibt aus */
            erledigt = true;
            clearInterval(state.vidIv);
            state.vidIv = null;
            return;
        }
        if (Date.now() - t0 > 12000) { clearInterval(state.vidIv); state.vidIv = null; wechsel(); }
    }, 1000);
}

function playHlsJs(url, cb, video) {
    state.engine = "hlsjs";
    var cfg = hlsConfig(cb.kind);
    if (cb.kind === "live") cfg.startPosition = -1;
    else if (cb.startPosMs > 0) cfg.startPosition = cb.startPosMs / 1000 - 0.5;
    var hls = new Hls(cfg);
    state.hls = hls;
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, function () {
        /* Bild muss SOFORT kommen: startLoad(-1) laedt das letzte
           Segment der Playlist, statt vorne anzufangen und auf drei
           Segmente zu warten; zusaetzlich zieht startPosition:-1 in
           der Konfig direkt ans Live-Ende. Der Rest wird im
           Hintergrund geholt. */
        if (cb.kind === "live") { try { hls.startLoad(-1); } catch (e) {} }
        video.play().catch(function () {});
    });
    /* Bei wachsender Playlist ohne Sequenz-Fortschreibung rutscht die
       Live-Position weg. Wer mehr als 12 s hinterherhaengt, wird
       zurueckgeholt - sonst laeuft der Puffer gegen abgelaufene
       Segmente und das Bild steht. */
    hls.on(Hls.Events.LEVEL_UPDATED, function (evt, data) {
        if (cb.kind !== "live" || !data.details || !data.details.live) return;
        var ziel = hls.liveSyncPosition;
        if (ziel !== null && ziel !== undefined && video.currentTime < ziel - 12) {
            video.currentTime = ziel;
        }
    });
    hls.on(Hls.Events.ERROR, function (evt, data) {
        if (data.fatal) {
            if (cb.kind === "live") {
                if (data.type === Hls.ErrorTypes.NETWORK_ERROR) { hls.startLoad(-1); }
                else { hls.recoverMediaError(); }
            }
            else { show("view-home"); }
        }
    });
}

/* ---------------------------------------------------------------------
 *  VOD-Watchdog (1.5.210): Serien/Filme laufen nativ in der Hardware-
 *  Pipeline. Fuer Live gibt es wdTick (Stillstand -> Neustart ans Live-
 *  Ende), fuer VOD gab es nichts: reisst der Provider die Verbindung
 *  oder verschluckt der Player einen Fehler, blieb schwarzes Bild stehen
 *  und der TV schmiss die App. Hier: Stillstand/Error messen, Quell-URL
 *  neu laden, auf die zuletzt gemerkte Position zuruecksetzen. Maximal
 *  drei Heilungsversuche, dann zurueck zur Startseite.
 * ------------------------------------------------------------------- */
function stopVodWatch() {
    if (!state.vodWatch) return;
    clearInterval(state.vodWatch.timer);
    if (state.vodWatch.errFn) {
        try { document.getElementById("video").removeEventListener("error", state.vodWatch.errFn); } catch (e) {}
    }
    state.vodWatch = null;
}

function startVodWatch(cb) {
    stopVodWatch();
    var video = document.getElementById("video");
    var w = state.vodWatch = { timer: null, errFn: null, meta: null };
    var letzterPos = 0, stille = 0, heilungen = 0, amHeilen = false;
    var startT = Date.now();
    var heilen = function (grund) {
        if (amHeilen || state.currentPlayback !== cb) return;
        if (heilungen >= 3) {
            telNow("VOD-AUS " + cb.channelId + " (" + grund + ")");
            stopVodWatch();
            show("view-home");
            return;
        }
        heilungen++;
        /* 1.5.214: Eskalation statt Dreimal-dasselbe. Bricht das MKV an
           Offset X zusammen, fuhren die Heilungen X-3, X-6, X-9 an - also
           dreimal in die Todeszone. Ab dem zweiten Versuch geht es von
           vorne los, damit ueberhaupt eine Wiedergabe zustande kommt. */
        var posS = 0;
        if (heilungen === 1 && letzterPos > 10) posS = letzterPos - 3;
        telNow("VOD-HEIL " + cb.channelId + " " + grund + " bei " + Math.round(posS) + "s #" + heilungen);
        amHeilen = true;
        letzterPos = posS;
        if (w.meta) { try { video.removeEventListener("loadedmetadata", w.meta); } catch (eM1) {} w.meta = null; }
        w.meta = function () {
            /* 1.5.214: nur wenn DIESER Titel noch laeuft und die Laenge
               bekannt ist - Seek in eine indexlose Datei (duration
               Infinity/NaN) war der Standbild-Ausloeser. */
            if (state.currentPlayback !== cb) return;
            var d = video.duration;
            if (isFinite(d) && d > 0 && posS < d - 2) {
                try { video.currentTime = posS; } catch (eS) {}
            }
            video.play().catch(function () {});
            setTimeout(function () { amHeilen = false; }, 5000);
        };
        video.addEventListener("loadedmetadata", w.meta, { once: true });
        video.src = cb.url;
        try { video.load(); } catch (e) {}
        /* Notausstieg: feuert loadedmetadata nie (genau der Fall, in dem
           geheilt wird), bliebe amHeilen fuer immer gesetzt. */
        setTimeout(function () { if (amHeilen && state.currentPlayback === cb) amHeilen = false; }, 15000);
    };
    w.errFn = function () {
        if (state.currentPlayback !== cb) return;
        /* 1.5.214: Die Anlaufphase (8 s) schuetzt nur den normalen Start.
           Danach ist ein Fehler bei readyState < 2 ein echter Startfehler -
           bisher schwieg die App dann bis zum schwarzen Schirm. */
        if (video.readyState < 2 && Date.now() - startT < 8000) return;
        heilen("fehler");
    };
    video.addEventListener("error", w.errFn);
    /* 1.5.211: Speicher entlasten, sobald der Player ruft - die verdeckten
       Listen/Poster des Serienmenues bleiben in Tizen im RAM, waehrend die
       Hardware-Pipeline ihr eigenes Puffer-Geld braucht (Hacken bis Hinflug).
       show()->homeViewsFrisch() baut alles beim Zurueckkehren neu auf. */
    setTimeout(function () {
        if (state.currentPlayback === cb) { try { memCleanup(1); } catch (eM) {} }
    }, 8000);
    w.timer = setInterval(function () {
        if (state.currentPlayback !== cb) { stopVodWatch(); return; }
        if (video.ended || amHeilen) return;
        /* 1.5.211: "Pausiert" ist auf Tizen-VOD kein Nutzerzustand - die App
           hat keine Pause-Taste/-Taste. Steht das Video von sich aus (kappter
           Seek in provider-seitige MKVs ohne Cues, abgewuergte Pipeline),
           erst wieder abspielen, dann heilen. */
        if (video.paused) {
            stille += 3;
            if (stille >= 6) {
                stille = 0;
                telNow("VOD-PAUSE " + cb.channelId + " bei " + Math.round(video.currentTime) + "s");
                try {
                    var pp = video.play();
                    if (pp && pp.catch) pp.catch(function () { heilen("pausiert"); });
                } catch (eP) { heilen("pausiert"); }
            }
            return;
        }
        if (video.currentTime > letzterPos + 0.5) { letzterPos = video.currentTime; stille = 0; return; }
        stille += 3;
        if (stille >= 15) { stille = 0; heilen("stillstand"); }
    }, 3000);
}

function startPlayback() {
    var cb = state.currentPlayback;
    show("view-player");
    document.getElementById("player-title").textContent = cleanDisplayTitle(cb.title);
    var video = document.getElementById("video");
    video.controls = false;

    if (state.hls) { try { state.hls.destroy(); } catch (e) {} state.hls = null; }
    /* 1.5.214: Erst alle Handler des vorherigen Titels abraeumen, dann
       aufraeumen. Sonst stapelten sich Seeks und OSD-Handler ueber die
       Wiedergaben hinweg (siehe vidListenerRaum oben). */
    vidListenerRaum();
    /* Vorheriges natives Setup sauber ausraeumen */
    try { video.pause(); } catch (e0) {}
    video.removeAttribute("src");
    try { video.load(); } catch (e) {}
    try { video.playbackRate = 1; } catch (e1) {}
    try { video.currentTime = 0; } catch (e2) {}

    var url = cb.url;

    if (cb.kind === "vod" && cb.startPosMs > 0) {
        vidAn("loadedmetadata", function () {
            if (state.currentPlayback !== cb) return;
            /* 1.5.214: KEIN Seek in eine Datei ohne bekannte Laenge. Die
               Provider-MKVs liefern duration = Infinity/NaN; ein Seek dorthin
               liess das Bild stehen bzw. riss die App mit. */
            var d = video.duration;
            if (!isFinite(d) || d <= 0) {
                try { telNow("VOD-SEEK-SKIP " + cb.channelId + " ohne Laenge"); } catch (e3) {}
                return;
            }
            var ziel = cb.startPosMs / 1000;
            if (ziel >= d - 5) return;
            /* Resume-Seek in MKVs ohne Cues ist der heissveraechtige
               Standbild-Crash - Marke setzt VOR der Tat. */
            try { telNow("VOD-SEEK " + cb.channelId + " -> " + Math.round(ziel) + "s"); } catch (e) {}
            try { video.currentTime = ziel; } catch (e4) {}
        });
    }

    var istHls = /\.m3u8(\?|$)/.test(url);
    /* Panel-Live (Xtream, /live/) antwortet mit 302 auf einen ANDEREN Host
       und liefert darin RELATIVE Segmentpfade ("/hls/xxx.ts"). Der native
       TV-HLS-Player loest die gegen die urspruengliche Adresse auf -> 404
       und schwarzes Bild. hls.js folgt der Umleitung und rechnet gegen die
       Endadresse, deshalb dort ZUERST hls.js; nativ nur als Rueckfall. */
    var panelLive = /\/live\//.test(url);
    if (istHls && panelLive && window.Hls && Hls.isSupported()) {
        playHlsJs(url, cb, video);
    } else if (istHls && kannNativHls()) {
        playNativ(url, cb, video, function () { playHlsJs(url, cb, video); });
    } else if (istHls && window.Hls && Hls.isSupported()) {
        playHlsJs(url, cb, video);
    } else if (!istHls) {
        /* VOD: mp4 direkt in die Hardware-Pipeline */
        playNativ(url, cb, video, null);
    } else {
        alert("Dieses Gerät unterstützt kein HLS.");
        show("view-home");
        return;
    }

    if (cb.kind === "vod") {
        /* 1.5.211: ontimeupdate feuert mehrfach pro Sekunde. resumeSetzen
           serialisierte bisher jedes Mal die komplette Resume-Karte und
           schrieb synchron ins localStorage - auf TV-Hardware die
          stoerendste Dauerlast waehrend der Wiedergabe (Hacken im Bild).
           Speichern jetzt hoechstens alle 15 s; onpause/onended schreiben
           weiterhin sofort, kein Fortschritt geht verloren. */
        var letzterResumeSchreib = 0;
        video.ontimeupdate = function () {
            var now = Date.now();
            if (video.currentTime > 5 && now - letzterResumeSchreib > 15000) {
                letzterResumeSchreib = now;
                resumeSetzen(cb.channelId, Math.floor(video.currentTime * 1000), cb.title);
            }
            /* Abspann-Rueckfrage: 5 s vor Schluss fragen, statt stumm zur
               naechsten Folge zu springen. Zurueck-Taste bricht ab. */
            if (state.queue.length > 0 && state.queueIdx + 1 < state.queue.length &&
                video.duration > 60 && (video.duration - video.currentTime) <= 5 &&
                !state.creditsShown) {
                state.creditsShown = true;
                showCreditsHint();
            }
        };
        /* 1.5.202: auch beim Pausieren/Verlassen sichern */
        video.onpause = function () {
            if (video.currentTime > 5) resumeSetzen(cb.channelId, Math.floor(video.currentTime * 1000), cb.title);
        };
        video.onended = function () {
            delete state.resume[cb.channelId];
            lsSet(profileScope("resume"), state.resume);
            playNextInQueue();
        };
    }

    var osd = document.getElementById("osd");
    if (osd) osd.classList.remove("hidden");
    /* OSD beim Senderwechsel/Start einblenden, sobald das erste Videobild laeuft.
       1.5.214: nur noch EIN Ausloeser (vorher playing + loadedmetadata + direkt
       = dreifacher Aufbau samt Ticker-Neustart). */
    vidAn("playing", function () {
        if (state.currentPlayback !== cb) return;
        showOsd(5000);
    });
    showOsd(5000);
    state.creditsShown = false;
    if (cb.kind === "live") { startWatchdog(); stopVodWatch(); }
    else { stopWatchdog(); if (cb.kind === "vod") startVodWatch(cb); else stopVodWatch(); }
}

/* ---------------------------------------------------------------------
 *  OSD (v1.5.0): transparent, mit Uhrzeit, EPG-Zeile, Laufzeitbalken.
 *  Live: Fortschritt im AKTUELLEN PROGRAMM, Endezeit + Rest.
 *  VOD: Position/Gesamtlaenge + Rest.
 * ------------------------------------------------------------------- */

function fmtRestMs(endMs) {
    var s = Math.max(0, Math.round((endMs - Date.now()) / 1000));
    if (s < 90) return s + " s";
    var m = Math.round(s / 60);
    if (m < 90) return m + " Min";
    return (Math.round(m / 30) / 2).toFixed(1).replace(".0", "") + " Std";
}

function fmtMs(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return (h ? h + ":" + ("0" + m).slice(-2) : String(m)) + ":" + ("0" + r).slice(-2);
}

function osdZu() {
    clearTimeout(state.osdTimer);
    clearTimeout(state.osdTicker);
    state.osdTicker = null;
    var osd = document.getElementById("osd");
    if (osd) osd.classList.add("hidden");
    /* Kopfzeile (Titel/Zurueck) verschwindet mit dem OSD */
    var vp = document.getElementById("view-player");
    if (vp) vp.classList.remove("ui-visible");
}

function updateOsdData() {
    var cb = state.currentPlayback;
    if (!cb) return osdZu();
    var video = document.getElementById("video");
    var bar = document.getElementById("osd-bar");
    var prog = document.getElementById("osd-progress");
    var links = document.getElementById("osd-elapsed");
    var rechts = document.getElementById("osd-remain");
    var sub = document.getElementById("osd-sub");
    var epgBox = document.getElementById("osd-epg");
    var nowTime = document.getElementById("osd-now-time");
    var nowTitle = document.getElementById("osd-now-title");
    var nowEnd = document.getElementById("osd-now-end");
    var nextEl = document.getElementById("osd-next");
    document.getElementById("osd-clock").textContent = new Date().toTimeString().slice(0, 5);

    if (cb.kind === "live") {
        var ch = cb.channel || null;
        var teile = [];
        if (ch && ch.num) teile.push("Kanal " + ch.num);
        if (ch && ch.categoryName) teile.push(ch.categoryName);
        sub.textContent = teile.join("  ·  ");
        if (teile.length) sub.classList.remove("hidden"); else sub.classList.add("hidden");

        var nn = ch ? nowNext(ch) : null;
        epgBox.classList.remove("hidden");
        if (nn && nn.now) {
            nowTime.textContent = hhmm(nn.now.start);
            nowTitle.textContent = nn.now.title || "";
            nowEnd.textContent = nn.now.stop
                ? (hhmm(nn.now.stop) + "  ·  noch " + fmtRestMs(nn.now.stop))
                : "";
            if (nn.now.stop > nn.now.start) {
                bar.classList.remove("hidden");
                var teil = (Date.now() - nn.now.start) / (nn.now.stop - nn.now.start);
                prog.style.width = Math.min(100, Math.max(0, Math.round(teil * 100))) + "%";
            } else {
                bar.classList.add("hidden");
            }
            if (nn.next && nn.next.title) {
                nextEl.textContent = "Danach:  " + hhmm(nn.next.start) + "  " + nn.next.title;
                nextEl.classList.remove("hidden");
            } else {
                nextEl.classList.add("hidden");
            }
        } else {
            nowTime.textContent = "";
            nowTitle.textContent = "Kein EPG für diesen Kanal";
            nowEnd.textContent = "";
            bar.classList.add("hidden");
            nextEl.classList.add("hidden");
        }
        links.textContent = "";
        rechts.textContent = "";
    } else {
        sub.classList.add("hidden");
        epgBox.classList.add("hidden");            /* VOD: kein EPG, nur Balken */
        var d = video.duration || 0, t = video.currentTime || 0;
        bar.classList.remove("hidden");
        if (d > 0) {
            prog.style.width = Math.min(100, Math.round(t / d * 100)) + "%";
            var pauseMark = video.paused ? " · ⏸" : "";
            links.textContent = fmtMs(t * 1000) + " von " + fmtMs(d * 1000) + pauseMark;
            rechts.textContent = "-" + fmtMs((d - t) * 1000);
        } else {
            prog.style.width = "0%";
            links.textContent = fmtMs(t * 1000) + (video.paused ? " · ⏸" : "");
            rechts.textContent = "";
        }
    }
}

function cleanDisplayTitle(t) {
    if (!t) return "";
    var s = String(t).trim();
    var prev = "";
    while (prev !== s) {
        prev = s;
        /* 1. Klammer-Tags/Prefixe: [DE], (DE), |DE|, [4K], [FHD], etc. */
        s = s.replace(/^(?:\[[^\]]{1,10}\]|\([^\)]{1,10}\)|\|[^\|]{1,10}\|)\s*/i, "");
        /* 2. 2-4 Buchstaben Laenderkuerzel mit Trennzeichen: DE -, TR :, UK |, USA /, etc. */
        s = s.replace(/^[A-Za-z]{2,4}\s*[-:|/•~]\s*/, "");
        /* 3. 2 Buchstaben Laenderkuerzel direkt mit Bindestrich (z.B. DE-RTL, aber nicht DELAY) */
        s = s.replace(/^[A-Za-z]{2}-(?!([A-Za-z]{3,}\b))/, "");
    }
    return s.trim() || t;
}

function showOsd(dauerMs) {
    var cb = state.currentPlayback;
    if (!cb) return;
    var osd = document.getElementById("osd");
    osd.classList.remove("hidden");
    /* Kopfzeile (Titel + Zurueck) erscheint zusammen mit dem OSD */
    var vp = document.getElementById("view-player");
    if (vp) vp.classList.add("ui-visible");
    document.getElementById("osd-title").textContent = cleanDisplayTitle(cb.title);
    /* Senderlogo im festen Feld (immer gleiche Groesse) */
    var logoBox = document.getElementById("osd-logo-box");
    var logoImg = document.getElementById("osd-logo");
    if (logoBox && logoImg) {
        var src = (cb.channel && cb.channel.stream_icon) ? cb.channel.stream_icon : "";
        logoImg.onerror = function () { logoBox.classList.add("hidden"); };
        if (src) {
            if (logoImg.getAttribute("src") !== src) logoImg.setAttribute("src", src);
            logoBox.classList.remove("hidden");
        } else {
            logoImg.removeAttribute("src");
            logoBox.classList.add("hidden");
        }
    }
    clearTimeout(state.osdTimer);
    clearTimeout(state.osdTicker);
    updateOsdData();
    /* Balken laeuft im Sekundentakt mit, auch wenn nichts passiert */
    state.osdTicker = setTimeout(function tick() {
        var osd2 = document.getElementById("osd");
        if (!osd2 || osd2.classList.contains("hidden")) { state.osdTicker = null; return; }
        updateOsdData();
        state.osdTicker = setTimeout(tick, 1000);
    }, 1000);
    state.osdTimer = setTimeout(osdZu, dauerMs || 5000);
}

/* ---------------------------------------------------------------------
 *  Staffel-Schlange (Paritaet zu Desktop "Staffel laden")
 *  Der Fernseher hat keinen Offline-Speicher — statt herunterzuladen wird
 *  die Staffel als Schlange abgespielt: eine Folge endet, die naechste
 *  startet. Bereits zu Ende gesehene Folgen werden uebersprungen.
 * ------------------------------------------------------------------- */

function startSeason(show, seasonKey, episodes) {
    var liste = (episodes || []).slice().sort(function (a, b) {
        return (parseInt(a.episode_num) || 999) - (parseInt(b.episode_num) || 999);
    });
    if (liste.length === 0) return;
    state.queue = liste.map(function (ep) {
        return {
            id: ep.id,
            ext: ep.container_extension || "mp4",
            num: ep.episode_num,
            season: seasonKey,
            title: show.name + " S" + seasonKey + "E" + (ep.episode_num || "?")
        };
    });
    /* Erste noch nicht zu Ende gesehene Folge */
    var start = 0;
    for (var i = 0; i < state.queue.length; i++) {
        var item = state.queue[i];
        var gesehen = resumeHolen("vod:series:" + item.id);
        if (gesehen < 60000) { start = i; break; }
    }
    state.queueIdx = start;
    playQueueItem();
}

/* 1.5.15: Fortsetzen-Rueckfrage - "Fortsetzen ab ..." oder "Von vorne".
   Nutzt das Verwaltungs-Overlay (#menu-overlay), dessen Steuerkreuz-Nav
   laeuft automatisch. */
window.frageFortsetzen = function (titel, ms, weiterFn, vorneFn) {
    var s = Math.floor(ms / 1000);
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    var zeit = (h ? h + ":" + (m < 10 ? "0" : "") + m : String(m)) + ":" + (sec < 10 ? "0" : "") + sec;
    var t = document.getElementById("menu-title");
    t.textContent = "Fortsetzen";
    var body = document.getElementById("menu-body");
    body.innerHTML = '<div class="menu-note">' + esc(titel) + ' ist bei <b>' + esc(zeit) + '</b> gespeichert.</div>' +
        '<div><button class="menu-btn primary" id="ff-weiter">▶ Fortsetzen ab ' + esc(zeit) + '</button>' +
        '<button class="menu-btn" id="ff-vorne">↺ Von vorne abspielen</button>' +
        '<button class="menu-btn mini" id="ff-abbrechen">Abbrechen</button></div>';
    document.getElementById("ff-weiter").onclick = function () { closeMenu(); weiterFn(); };
    document.getElementById("ff-vorne").onclick = function () { closeMenu(); vorneFn(); };
    document.getElementById("ff-abbrechen").onclick = function () { closeMenu(); };
    document.getElementById("menu-overlay").classList.remove("hidden");
    fokusSetzen(document.getElementById("ff-weiter"));
};

function playQueueItem() {
    var item = state.queue[state.queueIdx];
    if (!item) { state.queue = []; state.queueIdx = -1; show("view-home"); return; }
    var pos = resumeHolen("vod:series:" + item.id);
    if (pos < 30000) pos = 0;
    /* 1.5.15: gespeicherte Position abfragen, nicht stumm weiterspielen. */
    if (pos >= 30000) {
        frageFortsetzen(item.title, pos, function () { playVod(seriesUrl(item.id, item.ext), item.title, "vod:series:" + item.id, pos); }, function () {
            delete state.resume["vod:series:" + item.id]; lsSet(profileScope("resume"), state.resume);
            playVod(seriesUrl(item.id, item.ext), item.title, "vod:series:" + item.id, 0);
        });
        return;
    }
    playVod(seriesUrl(item.id, item.ext), item.title, "vod:series:" + item.id, pos);
}

function playNextInQueue() {
    if (state.queue.length === 0 || state.queueIdx + 1 >= state.queue.length) {
        state.queue = [];
        state.queueIdx = -1;
        return;
    }
    state.queueIdx++;
    playQueueItem();
}

function showCreditsHint() {
    var hint = document.getElementById("credits-hint");
    if (!hint) {
        hint = document.createElement("div");
        hint.id = "credits-hint";
        hint.className = "credits-hint";
        document.getElementById("view-player").appendChild(hint);
    }
    var item = state.queue[state.queueIdx + 1];
    hint.innerHTML = 'Naechste Folge: <b>' + esc(item ? item.title : "") + '</b><br>' +
        '<span class="credits-sub">Zurueck-Taste bricht ab</span>';
    hint.classList.remove("hidden");
    setTimeout(function () { hint.classList.add("hidden"); }, 5000);
}

/* ---------------------------------------------------------------------
 *  QR-Overlay: der Fernseher kann keine Links oeffnen. Verweise auf
 *  IMDb / Filmstarts werden als QR-Code gezeigt und mit dem Handy gescannt.
 * ------------------------------------------------------------------- */

function showQrOverlay(titel, url) {
    document.getElementById("menu-title").textContent = titel;
    var body = document.getElementById("menu-body");
    body.innerHTML = '<div class="qr-box menu-qr" id="menu-qr-box"></div>' +
        '<div class="menu-note">' + esc(url) + '</div>';
    document.getElementById("menu-overlay").classList.remove("hidden");
    var box = document.getElementById("menu-qr-box");
    if (typeof qrcode !== "function") { box.textContent = url; return; }
    for (var v = 1; v <= 40; v++) {
        try {
            var q = qrcode(v, "M");
            q.addData(url); q.make();
            var n = q.getModuleCount(), cell = 5, tbl = document.createElement("table");
            tbl.style.borderCollapse = "collapse";
            for (var r2 = 0; r2 < n; r2++) {
                var tr = document.createElement("tr");
                for (var c = 0; c < n; c++) {
                    var td = document.createElement("td");
                    td.style.width = cell + "px"; td.style.height = cell + "px";
                    td.style.border = "none";
                    td.style.background = q.isDark(r2, c) ? "#0B0E14" : "#FFFFFF";
                    tr.appendChild(td);
                }
                tbl.appendChild(tr);
            }
            box.innerHTML = ""; box.appendChild(tbl);
            return;
        } catch (e) { /* naechste Version */ }
    }
    box.textContent = url;
}

function markWatched(id) {
    state.recent = [id].concat(state.recent.filter(function (x) { return x !== id; })).slice(0, 10);
    lsSet(profileScope("recent"), state.recent);
}

/* =====================================================================
 *  MERKEN — Watchlist (v1.5.0)
 *
 *  Filme und Serien, die interessieren, landen auf der Merkenliste.
 *  Pro Profil gespeichert. OK in einer Merk-Kachel oeffnet das Detail.
 * ===================================================================== */

function watchHas(kind, id) {
    return !!state.watch[kind + ":" + id];
}

function watchToggle(kind, obj) {
    var key = kind + ":" + (obj.stream_id || obj.series_id);
    if (state.watch[key]) {
        delete state.watch[key];
        lsSet(profileScope("watch"), state.watch);
        return false;
    }
    state.watch[key] = {
        t: kind,
        name: obj.name,
        stream_id: obj.stream_id || 0,
        series_id: obj.series_id || 0,
        container_extension: obj.container_extension || "mp4",
        stream_icon: obj.stream_icon || obj.cover || "",
        category_name: obj.category_name || obj.genre || "",
        rating_5based: obj.rating_5based || 0,
        added: Date.now()
    };
    lsSet(profileScope("watch"), state.watch);
    return true;
}

function renderWatch() {
    var grid = document.getElementById("watch-grid");
    var anz = Object.keys(state.watch).length;
    document.getElementById("watch-count").textContent = anz ? anz + " gemerkt" : "Deine Merkliste";
    grid.innerHTML = "";
    var eintraege = Object.keys(state.watch).map(function (k) { return state.watch[k]; });
    eintraege.sort(function (a, b) { return (b.added || 0) - (a.added || 0); });
    if (!eintraege.length) {
        var leer = document.createElement("div");
        leer.className = "watch-leer";
        leer.textContent = "Noch nichts gemerkt — im Film- oder Serien-Detail auf ☆ Merken druecken.";
        grid.appendChild(leer);
        return;
    }
    eintraege.forEach(function (it) {
        var el = document.createElement("div");
        var poster = it.stream_icon || "";
        el.className = "grid-item";
        el.tabIndex = 0;
        el.innerHTML = '<div class="poster">' + (poster ? '<img src="' + esc(poster) + '" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">' : '<div class="poster-empty">' + (it.t === "series" ? "📺" : "🎬") + '</div>') + '</div>' +
            '<div class="grid-title">' + esc(it.name) + '</div>' +
            '<div class="watch-badge">' + (it.t === "series" ? "Serie" : "Film") + '</div>';
        var objekt = it;
        if (it.t === "movie") {
            var m2 = null;
            for (var i = 0; i < state.vodMovies.length; i++) {
                if (String(state.vodMovies[i].stream_id) === String(it.stream_id)) { m2 = state.vodMovies[i]; break; }
            }
            if (m2) objekt = m2;
        }
        el.onclick = function () {
            if (objekt.t === "series") openSeriesDetail(objekt);
            else openMovieDetail(objekt);
        };
        grid.appendChild(el);
    });
}

/* =====================================================================
 *  VORSCHAUfenster (v1.5.0)
 *
 *  Fokus ruht 900 ms auf einem Sender -> kleines stilles Bild + die
 *  EPG-Zeile des laufenden Programms darunter, mit Fortschrittsbalken.
 *  Zwei Dekoder gehen auf diesem Geraet (Hardware-UMS-Pipeline);
 *  bleibt das Vorschaubild 6 Sekunden leer oder zeigt Fehler, greift
 *  eine Notbremse (3 x probieren, dann fuer die Sitzung aus).
 * ===================================================================== */

var PV_DWELL_MS = 900;
var PV_TIMEOUT_MS = 6000;

function vorschauEin() { return lsGet("vorschau", "ein") === "ein"; }

/* 1.5.61: Programmnummern in der Senderliste ein-/ausschaltbar.
   Der Schalter wirkt nur auf die Anzeige - c.num bleibt fuer Sortierung
   und Ansagen unangetastet. */
function nummernEin() { return lsGet(profileScope("zeige_nums"), "ein") === "ein"; }

function pvPlan(sid) {
    if (!vorschauEin() || state.pv.fails >= 3) { pvStop(); return; }
    if (state.currentView !== "view-home" || state.tab !== "live") { pvStop(); return; }
    if (state.pv.sid === sid) return;   /* ruht schon - nichts neu */
    pvStop();
    state.pv.sid = sid;
    state.pv.timer = setTimeout(function () { pvStart(sid); }, PV_DWELL_MS);
}

function pvStart(sid) {
    var box = document.getElementById("preview-box");
    var v = document.getElementById("pv-video");
    var ch = state.visibleChans[state.chansIdx[String(sid)]];
    if (!box || !v || !ch) { pvStop(); return; }
    box.classList.remove("hidden");
    document.getElementById("pv-title").textContent = ch.name || "";
    document.getElementById("pv-epg").textContent = "Vorschau wird vorbereitet…";
    document.getElementById("pv-progress").style.width = "0%";
    v.src = ch.__demoUrl || liveUrl(ch.stream_id, ch.__pi || 0);
    v.muted = true;
    var p = v.play(); if (p && p.catch) p.catch(function () {});
    var t0 = Date.now();
    clearInterval(state.pv.tick);
    state.pv.tick = setInterval(function () {
        var v2 = document.getElementById("pv-video");
        if (!v2 || state.pv.sid !== sid) { clearInterval(state.pv.tick); return; }
        var nn = nowNext(ch);
        var el = document.getElementById("pv-epg");
        var pr = document.getElementById("pv-progress");
        if (nn && nn.now) {
            el.textContent = hhmm(nn.now.start) + " " + nn.now.title + " · noch " + fmtRestMs(nn.now.stop);
            if (nn.now.stop > nn.now.start) {
                pr.style.width = Math.min(100, Math.max(0, Math.round((Date.now() - nn.now.start) / (nn.now.stop - nn.now.start) * 100))) + "%";
            }
        } else {
            el.textContent = "Keine EPG-Daten";
        }
        if (Date.now() - t0 > PV_TIMEOUT_MS && v2.readyState < 2) {
            clearInterval(state.pv.tick);
            state.pv.fails++;
            if (el) el.textContent = "Vorschau hier nicht verfuegbar.";
            pvHalt();
            state.pv.sid = null;
        }
    }, 800);
}

function pvHalt() {
    var v = document.getElementById("pv-video");
    if (!v) return;
    v.pause();
    v.removeAttribute("src");
    try { v.load(); } catch (e) {}
}

function pvStop() {
    clearTimeout(state.pv.timer);
    clearInterval(state.pv.tick);
    state.pv.timer = null;
    state.pv.tick = null;
    state.pv.sid = null;
    pvHalt();
    var box = document.getElementById("preview-box");
    if (box) box.classList.add("hidden");
}

/* Video-Fehler in der Vorschau: sofortige Notbremse */
function pvFehlerInit() {
    var v = document.getElementById("pv-video");
    if (!v) return;
    v.addEventListener("error", function () {
        if (!state.pv.sid) return;
        state.pv.fails++;
        var el = document.getElementById("pv-epg");
        if (el) el.textContent = "Vorschau hier nicht verfuegbar.";
        clearInterval(state.pv.tick);
        pvHalt();
        state.pv.sid = null;
        setTimeout(function () { if (!state.pv.sid) pvStop(); }, 1500);
    });
    v.addEventListener("playing", function () { state.pv.fails = 0; });
}

/* =====================================================================
 *  GRUPPEN-VERWALTUNG (v1.5.0)
 *
 *  Vollbild-Verwaltung: alle Gruppen markiert; mit OK wird abgewaehlt,
 *  was weg soll; "Nur markierte zeigen" blendet ALLEN Rest aus — genau
 *  der Workflow: alles markieren, nur Gewolltes auswaehlen, dann alles
 *  Unerwuenschte ausblenden. Pro Bereich (Live/Filme/Serien), gleiche
 *  Speicher wie die bisherige Farb-Tasten-Verwaltung.
 * ===================================================================== */

function gSourceCats(scope) {
    scope = scope || state.gScope;
    return scope === "movies" ? state.vodCategories
        : scope === "series" ? state.seriesCategories
        : state.categories;
}

function openGroups(scope) {
    state.gScope = scope || "live";
    show("view-groups");
    renderGroups();
    /* Fokus SOFORT auf eine Gruppen-Zeile: ohne diesen Schritt bleibt
       activeElement BODY - kein Fokus-Marker sichtbar, die erste
       Pfeiltaste springt in die Knopf-Zeile (Smarty: "focus fehlt
       komplett, ich weiss nicht wo ich bin"). */
    fokusSetzen(document.querySelector("#grp-list .grp-row"));
}

function renderGroups() {
    var scope = state.gScope;
    document.querySelectorAll("#grp-scopes .grp-nav").forEach(function (b) {
        b.classList.toggle("active", b.getAttribute("data-scope") === scope);
    });
    var prefs = makeCatPrefs(scope);
    /* Aktiven Sortiermodus an den Knöpfen markieren */
    var modus = prefs.sortMode();
    var kMap = { num: "btn-grp-num", name: "btn-grp-name", manual: "btn-grp-man" };
    ["btn-grp-num", "btn-grp-name", "btn-grp-man"].forEach(function (bid) {
        var b = document.getElementById(bid);
        if (b) b.classList.toggle("active", kMap[modus] === bid);
    });
    var cats = gSourceCats(scope);
    var list = document.getElementById("grp-list");
    /* 1.5.60: Scrollposition und Fokuszeile ueber den Neuaufbau retten.
       Vorher landete man nach jedem Sortier-/Verschiebe-Schritt wieder
       ganz oben in einer 112-Zeilen-Liste. */
    var vorherTop = list.scrollTop;
    var vorherFocusId = null;
    var af = document.activeElement;
    if (af && af.getAttribute && list.contains(af)) vorherFocusId = af.getAttribute("data-gid");
    list.innerHTML = "";
    /* 1.5.59: eigener Knopf fuer die LISTEN-Sortierung (Filme/Serien).
       Bei Live-TV gibt es ihn nicht - dort sortiert der Sender-Apply. */
    var lsBtn = document.getElementById("btn-grp-listsort");
    if (lsBtn) {
        if (scope === "live") lsBtn.classList.add("hidden");
        else {
            lsBtn.classList.remove("hidden");
            lsBtn.textContent = vodSortMode(scope) === "name" ? "🎬 Liste: A–Z" : "🎬 Liste: Nummer";
        }
    }

    /* Filme/Serien werden nachgeladen, wenn die Verwaltung vorher noch nie
       geoeffnet war (dort ist der Ladevorgang tab-gekoppelt). */
    if (!cats.length && scope !== "live" && !(scope === "movies" ? state.vodLoading : state.seriesLoading)) {
        var statusZeile = document.createElement("div");
        statusZeile.className = "grp-hint";
        statusZeile.textContent = scope === "movies" ? "Filme werden geladen…" : "Serien werden geladen…";
        list.appendChild(statusZeile);
        var loader = scope === "movies" ? loadVod() : loadSeries();
        loader.then(function () {
            if (scope === "movies") { state.vodLoading = false; renderMovies(); }
            else { state.seriesLoading = false; renderSeries(); }
            if (state.currentView === "view-groups" && state.gScope === scope) renderGroups();
        }).catch(function () {
            if (scope === "movies") state.vodLoading = false; else state.seriesLoading = false;
            statusZeile.textContent = "Laden fehlgeschlagen.";
        });
        return;
    }

    state.grpMarks = {};
    cats.forEach(function (c) {
        state.grpMarks[String(c.category_id)] = !prefs.isHidden(c.category_id);
    });

    /* Zeilen im AKTIVEN Sortiermodus zeigen (wie die echten Listen) */
    var zeilen = cats.slice();
    var m = prefs.sortMode();
    if (m === "name") {
        zeilen.sort(function (a, b) { return (a.category_name || "").localeCompare(b.category_name || "", "de"); });
    } else if (m === "manual") {
        var ord = prefs.currentOrder(cats);
        var sortiert = [];
        ord.forEach(function (id) {
            for (var q = 0; q < zeilen.length; q++) {
                if (String(zeilen[q].category_id) === String(id)) { sortiert.push(zeilen[q]); zeilen.splice(q, 1); break; }
            }
        });
        zeilen = sortiert.concat(zeilen);
    }

    var zaehler = null;
    if (scope === "live") {
        zaehler = {};
        state.channels.forEach(function (ch) {
            var k = String(ch.category_id);
            zaehler[k] = (zaehler[k] || 0) + 1;
        });
    }

    /* 1.5.59: ZULETZT `zeilen` rendern, nicht `cats`. Vorher wurde die
       sortierte Liste berechnet und dann weggeworfen - die Gruppenliste
       stand IMMER in Anbieter-Reihenfolge, egal was Nummer/A-Z/Manuell
       sagte. Genau das war der Eindruck "sortieren laeuft nicht richtig". */
    zeilen.forEach(function (c) {
        var id = String(c.category_id);
        /* 1.5.5: OK/Klick auf der Zeile MARKIERT direkt (und speichert
           sofort) - das erwartete Verhalten. Verwalten (Umbenennen,
           Reihenfolge-Menue) bleibt im Mehrfach-Workflow bzw. ueber
           Zeiger-Halten/Halten-FBs in den Seiten-Kategorien. */
        var row = document.createElement("div");
        row.className = "grp-row grp-nav" + (state.grpMarks[id] ? "" : " grp-off");
        row.tabIndex = 0;
        row.setAttribute("data-gid", id);
        var anzahl = zaehler ? " · " + (zaehler[id] || 0) + " Sender" : "";
        row.setAttribute("data-row-name", c.category_name || "Unbenannt");
        var name = c.category_name || "Unbenannt";
        row.textContent = (state.grpMarks[id] ? "●  " : "○  ") + name + anzahl;
        row.onclick = function () {
            var jetzt = !state.grpMarks[id];
            state.grpMarks[id] = jetzt;
            prefs.setHidden(id, !jetzt);   /* sofort speichern - "Zurueck" verliert nichts */
            row.className = "grp-row grp-nav" + (jetzt ? "" : " grp-off");
            row.textContent = (jetzt ? "●  " : "○  ") + name + anzahl;
            grpStatusZeile((jetzt ? "Ein" : "Aus") + ": " + name + " · gespeichert");
        };
        list.appendChild(row);
    });

    /* 1.5.60: Position und Fokus wiederherstellen (siehe oben).
       Reihenfolge ist entscheidend: fokusSetzen() macht focus() +
       scrollIntoView("nearest") - direkt nach dem Aufbau hat der Container
       noch keine Hoehe, dann springt die Liste auf 0 (auf dem TV gemessen:
       400 -> 0). Deshalb Fokus MIT preventScroll, scrollTop danach - und
       nach dem Layout nochmal. */
    var wiederherstellen = function () {
        if (vorherFocusId) {
            var wf = list.querySelector('.grp-row[data-gid="' + vorherFocusId + '"]');
            if (wf) {
                try { wf.focus({ preventScroll: true }); } catch (e1) {
                    try { wf.focus(); } catch (e2) {}
                }
            }
        }
        if (vorherTop) list.scrollTop = vorherTop;
    };
    wiederherstellen();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(wiederherstellen);
    setTimeout(wiederherstellen, 0);
}

function grpAllesAusblenden() {
    /* Startpunkt des inversen Workflows: ALLES ausblenden, dann die
       anzuzeigenden Gruppen markieren, BLAU (nur markierte zeigen). */
    var scope = state.gScope;
    var prefs = makeCatPrefs(scope);
    prefs.setAllHidden(gSourceCats(scope), true);   /* sofort speichern */
    Object.keys(state.grpMarks).forEach(function (k) { state.grpMarks[k] = false; });
    document.querySelectorAll("#grp-list .grp-row").forEach(function (row) {
        state.grpMarks[row.getAttribute("data-gid")] = false;
        row.className = "grp-row grp-nav grp-off";
        row.textContent = "○  " + (row.getAttribute("data-row-name") || "");
    });
    grpStatusZeile("Alle Gruppen ausgeblendet. Gruppen markieren, BLAU = nur markierte zeigen.");
    fokusSetzen(document.querySelector("#grp-list .grp-row"));
}
function grpStatusZeile(text) {
    /* 1.5.60: NICHT mehr in #grp-list haengen. Das war die Ursache fuer
       "springt bei jedem Klick nach oben": prepend() in den Scroll-
       Container schiebt den gesamten Inhalt nach unten, die Position
       unter dem Finger wandert weg. Beim Abwaehlen von 50 Gruppen war
       das unbenutzbar. Jetzt steht der Status in der Legende UNTER der
       Liste - ausserhalb des Scrollbereichs. */
    var t = document.getElementById("grp-status-text");
    if (t) { t.textContent = text; return; }
    var alt = document.querySelector("#grp-list .grp-hint.grp-status");
    if (alt) alt.textContent = text;
}
function grpAnwenden() {
    var scope = state.gScope;
    var cats = gSourceCats(scope);
    var prefs = makeCatPrefs(scope);
    var behalten = 0;
    cats.forEach(function (c) {
        var id = String(c.category_id);
        prefs.setHidden(c.category_id, !state.grpMarks[id]);
        if (state.grpMarks[id]) behalten++;
    });
    if (scope === "live") { renderLiveCategories(); renderLiveChannels(); }
    else if (scope === "movies") renderMovies();
    else renderSeries();
    /* 1.5.60: Hinweis in die Legende statt per prepend in die Liste -
       sonst springt die Liste nach dem Anwenden wieder nach oben, und der
       Fokus landete zusaetzlich auf der ersten Zeile. */
    grpStatusZeile(behalten + " Gruppen sichtbar, " + (cats.length - behalten) + " ausgeblendet.");
}

function grpAllesMarkieren() {
    var scope = state.gScope;
    var prefs = makeCatPrefs(scope);
    prefs.setAllHidden(gSourceCats(scope), false);   /* sofort speichern */
    Object.keys(state.grpMarks).forEach(function (k) { state.grpMarks[k] = true; });
    document.querySelectorAll("#grp-list .grp-row").forEach(function (row) {
        var id = row.getAttribute("data-gid");
        state.grpMarks[id] = true;
        row.className = "grp-row grp-nav";
        var name = row.getAttribute("data-row-name") || "";
        row.textContent = "●  " + name;
    });
}

function grpAlleEinblenden() {
    var scope = state.gScope;
    var prefs = makeCatPrefs(scope);
    var cats = gSourceCats(scope);
    cats.forEach(function (c) { prefs.setHidden(c.category_id, false); });
    if (scope === "live") { renderLiveCategories(); renderLiveChannels(); }
    else if (scope === "movies") renderMovies();
    else renderSeries();
    renderGroups();
}

function grpSortieren() {
    /* Re-Render im AKTUELL gespeicherten Sortiermodus. Der Modus selbst
       wird von den drei Buttons (Nummer/A-Z/Manuell) gesetzt. */
    var scope = state.gScope;
    if (scope === "live") { renderLiveCategories(); renderLiveChannels(); }
    else if (scope === "movies") renderMovies();
    else renderSeries();
    renderGroups();
    fokusSetzen(document.querySelector("#grp-list .grp-row"));
}

/* =====================================================================
 *  TRAILER (v1.5.0)
 *
 *  youtube_trailer kommt aus get_vod_info. Der Versuch laeuft als
 *  YouTube-iFrame; rendert das Geraet den nicht, bleibt der Hinweis
 *  auf den QR-Fallback. Zurueck-Taste schliesst.
 * ===================================================================== */

function openTrailer(ytId, zurueckTab) {
    state.trailerBack = zurueckTab || "movies";
    /* Detailansicht merken: Zurueck fuehrt ins Detail zurueck, nicht zur Liste */
    state.trailerFrom = (state.currentView === "view-series-detail") ? "view-series-detail" : "view-movie-detail";
    show("view-trailer");
    var frame = document.getElementById("trailer-frame");
    var id = String(ytId).replace(/^.*[?&]v=/, "").replace(/^.*youtu\.be\//, "").replace(/[&].*$/, "");
    frame.src = "https://www.youtube.com/embed/" + id + "?autoplay=1&rel=0";
    document.getElementById("btn-trailer-back").onclick = function () {
        frame.src = "";
        show(state.trailerFrom);
    };
    document.getElementById("trailer-hint").textContent = "Bild bleibt dunkel? Zurück drücken — QR-Code zum Handy!";
}

/* =====================================================================
 *  Tabs
 * ===================================================================== */

function activateTab(tab) {
    document.querySelectorAll(".tab").forEach(function (t) { t.classList.toggle("active", t.dataset.tab === tab); });
    var panes = ["live", "movies", "series", "watch", "epg", "downloads", "cam"];
    panes.forEach(function (p) {
        document.getElementById("pane-" + p).classList.toggle("hidden", p !== tab);
    });
    pvStop();
    state.tab = tab;
    if (tab === "cam") {
        renderCamGrid();
        /* v1.5.186: Server ist eingerichtet, Liste aber noch leer (App-Start vor
           dem Speichern) -> jetzt laden und neu zeichnen. */
        if (camListe().length === 0 && camServerUrl() && typeof camServerLaden === "function") {
            camServerLaden().then(function () { renderCamGrid(); if (typeof tabsAnpassen === "function") tabsAnpassen(); });
        }
    }
    if (typeof tabsAnpassen === "function") setTimeout(tabsAnpassen, 0);
    /* WICHTIG: state.vodMovies startet als [] - und ![] ist in JS false.
       Die Bedingung "!state.vodMovies" war deshalb nie erfuellt und
       loadVod() wurde beim Tab-Wechsel NIE gerufen: Filme und Serien
       blieben auf dem Fernseher dauerhaft leer. Auf Laenge pruefen. */
    if ((tab === "movies" || tab === "series") && jfToken() && !state.jfNachladen) {
        var hatJfF = (state.vodMovies || []).some(function (m) { return m.__jf; });
        var hatJfS = (state.seriesShows || []).some(function (s) { return s.__jf; });
        /* 1.5.216: Tizen haelt die App wochenlang am Leben und jfVodLaden lief
           bisher NUR beim App-Start (bzw. wenn die Liste ganz leer war).
           Neuzugaenge in Jellyfin tauchten darum im TV-Player nie auf,
           obwohl der Browser sie abspielte. Jetzt bei Tab-Wechsel nachladen,
           wenn die Liste leer ist oder aelter als 5 Minuten (TTL). */
        var jfAlter = state.jfZeit ? (Date.now() - state.jfZeit) : Infinity;
        var jfVeraltet = jfAlter > 300000;
        if ((tab === "movies" && (!hatJfF || jfVeraltet)) ||
            (tab === "series" && (!hatJfS || jfVeraltet))) {
            state.jfNachladen = true;
            jfVodLaden().then(function () { state.jfNachladen = false; });
        }
    }
    if (tab === "movies" && (!state.vodMovies || state.vodMovies.length === 0) && !state.vodLoading) {
        state.vodLoading = true;
        document.getElementById("movies-count").textContent = "Filme werden geladen…";
        loadVod().then(function () {
            state.vodLoading = false;
            renderMovies();
        }).catch(function (e) {
            state.vodLoading = false;
            document.getElementById("movies-count").textContent = "Fehler: " + e.message;
        });
    }
    if (tab === "watch") {
        /* Merken braucht unter Umstaenden die VOD-Daten (Poster-Feinsicht) */
        if ((!state.vodMovies || state.vodMovies.length === 0) && !state.vodLoading) {
            state.vodLoading = true;
            loadVod().then(function () { state.vodLoading = false; if (state.tab === "watch") renderWatch(); })
                .catch(function () { state.vodLoading = false; if (state.tab === "watch") renderWatch(); });
        }
        renderWatch();
    }
    if (tab === "series" && (!state.seriesShows || state.seriesShows.length === 0) && !state.seriesLoading) {
        state.seriesLoading = true;
        document.getElementById("series-count").textContent = "Serien werden geladen…";
        loadSeries().then(function () {
            state.seriesLoading = false;
            renderSeries();
        }).catch(function (e) {
            state.seriesLoading = false;
            var el2 = document.getElementById("series-count");
            if (el2) el2.textContent = "Fehler: " + e.message;
        });
    }
    if (tab === "epg") {
        if (state.xmltv) { renderEpg(); }
        else {
            document.getElementById("epg-grid").innerHTML = '<div class="epg-empty">EPG-Daten werden geladen…</div>';
            loadXmltv().then(renderEpg).catch(function () { renderEpg(); });
        }
    }
    if (tab === "downloads") renderDownloads();
}

/* =====================================================================
 *  Downloads (webOS: kein Offline-Speicher auf dem TV, nur Hinweis)
 * ===================================================================== */

function renderDownloads() {
    var el = document.getElementById("downloads-list");
    document.getElementById("downloads-count").textContent = "0 offline verfügbar";
    el.innerHTML = '<div class="dl-empty">📥<br><br>Downloads sind auf diesem Gerät nicht verfügbar.<br>' +
        'Der webOS-Player streamt direkt — kein Offline-Speicher auf dem TV.</div>';
}

/* =====================================================================
 *  Settings
 * ===================================================================== */

/* =====================================================================
 *  v1.5.20: Eingabe am Handy — lokaler Server auf dem TV + QR-Code
 *  Der Server (qrweb/server.js, Node) laeuft im Heimnetz auf :8080 und
 *  nimmt Suchbegriff, Playlist- und EPG-Adressen sowie Freitext an.
 *  Die App liest die Eingaben ueber 127.0.0.1 ab — nichts verlaesst das
 *  Heimnetz, keine Daten gehen ins Internet.
 * ===================================================================== */
function qrwebEin() { return lsGet("qrweb", "aus") === "ein"; }

function qrwebHinweis(txt) {
    var st = document.getElementById("qrweb-status");
    if (st && txt) st.textContent = txt;
    var pm = document.getElementById("pair-msg");
    if (pm) pm.textContent = txt || "";
}

/* LAN-Adresse des TVs über die luna-Connection-API. */
function qrwebIp(cb) {
    if (state.qrIp) { cb(state.qrIp); return; }
    var fertig = false;
    function ja(ip) { if (fertig) return; fertig = true; if (ip) state.qrIp = ip; cb(ip || ""); }
    try {
        var req = (window.webOS && window.webOS.service && window.webOS.service.request) || null;
        if (!req) { ja(""); return; }
        req("luna://com.webos.service.connectionmanager", {
            method: "getStatus", parameters: {}, timeout: 4000,
            onSuccess: function (r) {
                var w = (r && r.wired) || {}, f = (r && r.wifi) || {};
                ja(w.ipAddress || f.ipAddress || "");
            },
            onFailure: function () { ja(""); },
            onComplete: function () {}
        });
    } catch (e) { ja(""); }
}

/* QR als HTML-Tabelle — genau der Weg, den auch die Kopplungsseite nutzt. */
function qrwebQr(url, box) {
    if (!box || typeof qrcode !== "function") return;
    var qr = null, v;
    for (v = 1; v <= 40; v++) {
        try { var q = qrcode(v, "M"); q.addData(url); q.make(); qr = q; break; } catch (e) {}
    }
    box.innerHTML = "";
    if (!qr) return;
    try {
        var n = qr.getModuleCount(), cell = 5, r, c, td, tr;
        var tbl = document.createElement("table");
        tbl.style.borderCollapse = "collapse";
        for (r = 0; r < n; r++) {
            tr = document.createElement("tr");
            for (c = 0; c < n; c++) {
                td = document.createElement("td");
                td.style.width = cell + "px";
                td.style.height = cell + "px";
                td.style.border = "none";
                td.style.background = qr.isDark(r, c) ? "#0B0E14" : "#FFFFFF";
                tr.appendChild(td);
            }
            tbl.appendChild(tr);
        }
        box.appendChild(tbl);
    } catch (e) { /* still */ }
}

function qrwebAnzeigen() {
    var panel = document.getElementById("qrweb-panel");
    var box = document.getElementById("qrweb-box");
    var urlEl = document.getElementById("qrweb-url");
    if (!panel || !box) return;
    if (!qrwebEin()) { panel.classList.add("hidden"); box.innerHTML = ""; return; }
    qrwebIp(function (ip) {
        if (!ip) {
            panel.classList.remove("hidden");
            if (urlEl) urlEl.textContent = "Keine Netzwerkadresse — Server läuft nur im Heimnetz";
            return;
        }
        var u = "http://" + ip + ":8080/";
        panel.classList.remove("hidden");
        if (urlEl) urlEl.textContent = u;
        qrwebQr(u, box);
    });
}

/* Eingaben vom Handy abholen (nur wenn der Schalter an ist).
   1.5.214: Auf Tizen gibt es keinen lokalen Server auf :8080 (der Code sagt
   das an anderer Stelle selbst). Der 2-s-Poller lief trotzdem endlos - auch
   mitten in Filmen - und fragte dauerhaft einen toten Port. Jetzt: nur
   starten, wenn ein Server existieren kann (Plattformweiche), nur solange
   nichts laeuft, Backoff bei Fehlschlaegen und sauberes Beenden. */
var qrPollFehler = 0;

function qrwebPoll() {
    if (state.qrPoll) return;
    /* webOS-Variante hatte einen lokalen Dienst; auf Tizen bewusst aus. */
    if (typeof window.__qrwebServerMoeglich === "function" && !window.__qrwebServerMoeglich()) return;
    if (window.tizen && !window.__qrwebServerMoeglich) return;
    var takt = 2000;
    state.qrPoll = setInterval(function () {
        if (!qrwebEin()) { clearInterval(state.qrPoll); state.qrPoll = null; return; }
        /* Waehrend der Wiedergabe nicht ins Netz stossen. */
        if (state.currentPlayback) return;
        try {
            var x = new XMLHttpRequest();
            x.open("GET", "http://127.0.0.1:8080/get", true);
            x.timeout = 2000;
            x.onload = function () {
                qrPollFehler = 0;
                if (x.status !== 200) return;
                var d = null;
                try { d = JSON.parse(x.responseText); } catch (e) { return; }
                if (!d || !d.ts || d.ts === state.qrLetzteTs) return;
                state.qrLetzteTs = d.ts;
                qrwebUebernehmen(d);
            };
            x.onerror = x.ontimeout = function () {
                /* Kein Server erreichbar: nach 3 Fehlversuchen aufhoeren,
                   statt dauerhaft alle 2 s ins Leere zu fragen. */
                qrPollFehler++;
                if (qrPollFehler >= 3) { clearInterval(state.qrPoll); state.qrPoll = null; }
            };
            x.send();
        } catch (e) { /* Server aus */ }
    }, takt);
}

function qrwebUebernehmen(d) {
    if (d.ziel === "search" && d.search) {
        var el = document.getElementById("live-search");
        if (el) el.value = d.search;
        state.liveQuery = d.search;
        show("view-home");
        renderLiveCategories();
        renderLiveChannels();
        qrwebHinweis(Tk("msg.search_from_phone", { q: d.search }));
        return;
    }
    if (d.ziel === "epg" && d.epg) {
        lsSet("epgurl", d.epg);
        qrwebHinweis("EPG-Adresse gespeichert");
        return;
    }
    if (d.ziel === "playlist" && d.url) {
        lsSet("m3uurl", d.url);
        qrwebHinweis("Playlist-Adresse übernommen — Einstellungen → Leitung");
        return;
    }
    if (d.ziel === "text" && d.text) {
        qrwebHinweis(d.text.slice(0, 180));
        return;
    }
}

function qrwebUmschalten() {
    var neu = qrwebEin() ? "aus" : "ein";
    lsSet("qrweb", neu);
    if (neu === "ein") qrwebPoll();
    renderSettings();
    qrwebAnzeigen();
}


/* ---------------------------------------------------------------------
 *  Sprachwaehler (v1.5.25): Liste ueber den Einstellungen, damit man bei
 *  38 Sprachen nicht durchklicken muss.
 * ------------------------------------------------------------------- */
function sprachPickerOeffnen() {
    var alt = document.getElementById("lang-picker");
    if (alt) alt.parentNode.removeChild(alt);
    var box = document.createElement("div");
    box.id = "lang-picker";
    var h = document.createElement("h3");
    h.textContent = T("Sprache");
    box.appendChild(h);
    var grid = document.createElement("div");
    grid.className = "lp-grid";
    I18N_SPRACHEN.forEach(function (s) {
        var d = document.createElement("div");
        d.className = "lp-item" + (s.code === state.lang ? " active" : "");
        d.textContent = s.name + (s.rtl ? "  ‏" : "");
        d.setAttribute("tabindex", "0");
        d.onclick = function () {
            i18nSetzen(s.code);
            box.parentNode.removeChild(box);
            renderSettings();
        };
        grid.appendChild(d);
    });
    box.appendChild(grid);
    document.body.appendChild(box);
    var erstes = box.querySelector(".lp-item.active") || box.querySelector(".lp-item");
    if (erstes) try { erstes.focus(); } catch (e) {}
}

function sprachPickerSchliessen() {
    var b = document.getElementById("lang-picker");
    if (b && b.parentNode) b.parentNode.removeChild(b);
    return !!b;
}

function renderSettings() {
    var vEl = document.getElementById("app-version");
    if (vEl) vEl.textContent = "v1.5.177";
    show("view-settings");
    setTimeout(function () { qrwebAnzeigen(); }, 60);
    var enabled = pinEnabled();
    document.getElementById("pin-status").textContent = enabled ? "An" : "Aus";
    document.getElementById("pin-status").style.color = enabled ? "#6FCF9F" : "#8FA3C8";
    document.getElementById("btn-pin-set").textContent = enabled ? "PIN ändern" : "PIN festlegen";
    document.getElementById("pin-form").classList.add("hidden");
    document.getElementById("pin-msg").textContent = "";
    document.getElementById("pin-input").value = "";
    document.getElementById("pin-confirm").value = "";

    /* v1.5.0: Gruppen, Vorschau, IMDb + komprimierter Systemstatus */
    var pvEl = document.getElementById("pv-status");
    if (pvEl) {
        pvEl.textContent = vorschauEin() ? "Ein" : "Aus";
        pvEl.style.color = vorschauEin() ? "#6FCF9F" : "#8FA3C8";
    }
    var nuEl = document.getElementById("num-status");
    if (nuEl) {
        nuEl.textContent = nummernEin() ? "Ein" : "Aus";
        nuEl.style.color = nummernEin() ? "#6FCF9F" : "#8FA3C8";
    }
    setTimeout(function () { if (typeof i18nApply === "function") i18nApply(); }, 40);
    var jfEl = document.getElementById("jf-status");
    if (jfEl) {
        jfEl.textContent = jfToken() ? (lsGet("jfname", "") || "OK") : T("Aus");
        jfEl.style.color = jfToken() ? "#6FCF9F" : "#8FA3C8";
    }
    var csEl = document.getElementById("camserver-status");
    if (csEl) {
        var su = camServerUrl();
        csEl.textContent = su ? su.replace(/^https?:\/\//, "") : T("Aus");
        csEl.style.color = su ? "#6FCF9F" : "#8FA3C8";
    }
    var lnEl = document.getElementById("lang-status");
    if (lnEl) lnEl.textContent = i18nName(state.lang || "de");
    var qwEl = document.getElementById("qrweb-status");
    if (qwEl) {
        qwEl.textContent = qrwebEin() ? "Ein" : "Aus";
        qwEl.style.color = qrwebEin() ? "#6FCF9F" : "#8FA3C8";
    }
    var imEl = document.getElementById("imdb-status");
    if (imEl) {
        imEl.textContent = lsGet("imdbinfo", "ein") === "ein" ? "Ein" : "Aus";
        imEl.style.color = lsGet("imdbinfo", "ein") === "ein" ? "#6FCF9F" : "#8FA3C8";
    }
    var grEl = document.getElementById("groups-status");
    if (grEl) {
        var liveHidden = lsGet(catK("live", "hidden"), []).length;
        var movHidden = lsGet(catK("movies", "hidden"), []).length;
        var serHidden = lsGet(catK("series", "hidden"), []).length;
        grEl.textContent = liveHidden + movHidden + serHidden ? "Gruppen ausgeblendet: " + (liveHidden + movHidden + serHidden) : "keine ausgeblendet";
    }
    var wdEl = document.getElementById("sys-status");
    if (wdEl) {
        var mg = state.memguard;
        wdEl.textContent = "Wächter " + state.wd.reconnects + "× · Speicher " +
            (mg.timer ? "aktiv" : "aus") + " · " + mg.bereinigungen + "× aufgeräumt";
    }
    var prof = state.activeProfile || "default";
    document.getElementById("about-status").textContent =
        "Smartys Player " + APP_VERSION + " (Tizen) · Profil " + prof;

    /* v1.5.52: Quellen-Schalter — Status der drei Kamera-/Stream-Quellen */
    var qPaare = [["src-firmen-status", quelleFirmen()], ["src-frei-status", quelleFrei()],
                  ["src-streams-status", quelleStreams()]];
    qPaare.forEach(function (p) {
        var el = document.getElementById(p[0]);
        if (!el) return;
        /* Deutsch schreiben, i18nApply (weiter unten, 40 ms) uebersetzt es. */
        el.textContent = p[1] ? "Ein" : "Aus";
        el.style.color = p[1] ? "#6FCF9F" : "#8FA3C8";
    });
    if (typeof quellenSchalterAnwenden === "function") quellenSchalterAnwenden();

    /* Leitung: nur die aktive wird geladen */
    var provs = state.providers || [];
    var li = activeLineIdx();
    var ssEl = document.getElementById("screensaver-status");
    if (ssEl) {
        ssEl.textContent = state.screensaver.registriert
            ? ("blockiert · " + state.screensaver.blockiert + "× abgefangen")
            : "nicht aktiv";
        ssEl.style.color = state.screensaver.registriert ? "#6FCF9F" : "#8FA3C8";
    }
    var lineEl = document.getElementById("line-status");
    var lineBtn = document.getElementById("btn-line");
    if (lineEl) {
        if (provs.length <= 1) {
            lineEl.textContent = provs.length ? (provs[0].label || provs[0].username) : "keine";
            if (lineBtn) lineBtn.classList.add("hidden");
        } else {
            var p0 = provs[li] || {};
            lineEl.textContent = (p0.label || p0.username || "?") + "  (" + (li + 1) + " von " + provs.length + ")";
            if (lineBtn) lineBtn.classList.remove("hidden");
        }
    }
}

/* Puffer-Regler: seit 1.4.0 spielt die native UMS-Pipeline die Live-Streams.
   Die Stufen sind nur noch fuer den hls.js-Fallback wirksam und sind
   bewusst NICHT mehr als Einstellungs-Knopf sichtbar. */

/* =====================================================================
 *  Speicherwaechter (v1.3.0)
 *
 *  Auf dem OLED65C17LB werden Apps bei knappem Speicher vom System
 *  beendet — der Nutzer sieht dann einfach wieder das TV-Bild, ohne
 *  Fehlermeldung. Also selber aufraeumen, BEVOR das System zuschlaegt.
 *
 *  Messkanaele (ein System-API ist mit einer Web-App nicht erreichbar):
 *  1) performance.memory: JS-Heap gegen sein Limit (747 MB)
 *  2) DOM-Knotenzahl: die native Seite des Speichers, die der Heap nicht
 *     sieht (Bilder, Layout-Objekte)
 *
 *  Alle 10 Sekunden, Hintergrund, ohne Unterbrechung. Die Wiedergabe
 *  (video/hls) wird NIE angefasst. Geraeumt wird: DOM nicht sichtbarer
 *  Ansichten (Daten bleiben, Beim-Betreten-Neu-Rendern laeuft ueber
 *  show() -> homeViewsFrisch()), Detail-HTML der verdeckten Detailseiten.
 *  Kritisch zusaetzlich: das EPG-Datenobjekt verwerfen - es ist der
 *  groesste Heap-Block und laedt sich verzoegert von allein neu.
 * ===================================================================== */

var MEM_WEICH_PCT = 62;      /* Heap-Anteil: sanfte Bereinigung */
var MEM_KRITISCH_PCT = 82;   /* harte Bereinigung */
var MEM_WEICH_NODES = 15000;
var MEM_KRITISCH_NODES = 40000;

function heapQuotePct() {
    return (window.performance && performance.memory && performance.memory.jsHeapSizeLimit)
        ? Math.round(performance.memory.usedJSHeapSize / performance.memory.jsHeapSizeLimit * 100)
        : -1;
}

function memCleanup(stufe) {
    var tab = state.tab || "live";
    var imPlayer = state.currentView === "view-player";
    var zuHause = state.currentView === "view-home";

    /* DOM der VERDECKTEN Ansichten leeren. Die aktive Ansicht bleibt
       stehen, damit der Nutzer nichts bemerkt. */
    if (!zuHause || tab !== "live") {
        var lc = document.getElementById("live-channels");
        if (lc) lc.innerHTML = "";
        var lk = document.getElementById("live-categories");
        if (lk && !zuHause) lk.innerHTML = "";
    }
    if (!zuHause || tab !== "movies") {
        var mg = document.getElementById("movies-grid");
        if (mg) mg.innerHTML = "";
    }
    if (!zuHause || tab !== "series") {
        var sg = document.getElementById("series-grid");
        if (sg) sg.innerHTML = "";
    }
    if (!zuHause || tab !== "epg") {
        var eg = document.getElementById("epg-grid");
        if (eg) eg.innerHTML = "";
    }
    /* Detailansichten: enthalten grosse Poster; nur leeren, wenn verdeckt */
    if (state.currentView !== "view-movie-detail") {
        var md = document.getElementById("movie-detail");
        if (md) md.innerHTML = "";
    }
    if (state.currentView !== "view-series-detail") {
        var sd = document.getElementById("series-detail");
        if (sd) sd.innerHTML = "";
    }
    /* Verdecktes Menue-Overlay */
    var ov = document.getElementById("menu-overlay");
    if (ov && ov.classList.contains("hidden")) {
        var mb = document.getElementById("menu-body");
        if (mb) mb.innerHTML = "";
    }

    if (stufe >= 2) {
        /* EPG verwerfen (groesster Datenblock). Im Player loescht das
           nur das OSD-Material; das Bild laeuft weiter. Nach einer
           Beruhigungsphase laedt es der Timer unten still neu. */
        state.xmltv = null;
        state.epgRows = null;
        var mg = state.memguard;
        if (mg.reloadTimer) clearTimeout(mg.reloadTimer);
        mg.reloadTimer = setTimeout(function () {
            /* 1.5.212: Der EPG-Nachzug (mehrere MB XML) laeuft nie parallel
               zur Wiedergabe - Netzstreit mit dem Stream war Hacken.
               Im Player wird er um 60 s verschoben, bis einer haelt. */
            if (state.currentView === "view-player") {
                mg.reloadTimer = setTimeout(function () {
                    if (!state.xmltv && state.currentView !== "view-player")
                        loadXmltv().then(function () {
                            if (state.tab === "epg" && state.currentView === "view-home") renderEpg();
                        }).catch(function () {});
                }, 60000);
                return;
            }
            if (!state.xmltv) loadXmltv().then(function () {
                if (state.tab === "epg" && state.currentView === "view-home") renderEpg();
            }).catch(function () {});
        }, 60000);
    }

    state.memguard.bereinigungen++;
    state.memguard.stufe = stufe;
    var mg2 = state.memguard;
    mg2.letztePct = heapQuotePct();
    try { mg2.letzteNodes = document.getElementsByTagName("*").length; } catch (eN) { mg2.letzteNodes = -1; }
    mg2.letzte = Date.now();
}

function memguardTick() {
    /* 1.5.212: Player-Ruhephase - das querySelectorAll("*") selbst war alle
       10 s ein schwerer Eingriff ins System, waehrend die Pipeline puffert.
       Im Player nur den billigen Heap-Wert fuehren, DOM-Zahlen ruhen. */
    if (state.currentView === "view-player") {
        var mgp = state.memguard;
        try { mgp.letztePct = heapQuotePct(); } catch (e) {}
        if (mgp.letztePct >= MEM_KRITISCH_PCT) memCleanup(2);
        return;
    }
    var pct = heapQuotePct();
    var nodes = -1;
    /* 1.5.214: getElementsByTagName liefert eine LIVE-Collection - kein
       NodeList-Aufbau ueber alle Knoten. Vorher lief alle 10 s ein
       vollstaendiger DOM-Durchlauf nur fuer eine Zahl. */
    try { nodes = document.getElementsByTagName("*").length; } catch (e) {}
    var mg = state.memguard;
    mg.letztePct = pct;
    mg.letzteNodes = nodes;

    var kritisch = (pct >= 0 && pct >= MEM_KRITISCH_PCT) || (nodes > 0 && nodes > MEM_KRITISCH_NODES);
    var weich = (pct >= 0 && pct >= MEM_WEICH_PCT) || (nodes > 0 && nodes > MEM_WEICH_NODES);
    if (kritisch) memCleanup(2);
    else if (weich) memCleanup(1);
}

/* Nach dem Zurueckkehren auf die Hauptansicht sicherstellen, dass die
   Listen nach einer Hintergrund-Bereinigung wieder da stehen. Die
   Render-Funktionen sind virtualisiert und billiger geworden (je ~20
   DOM-Zeilen), deshalb geht das bedenkenlos bei jedem Wechsel. */
function homeViewsFrisch() {
    if (state.channels && state.channels.length) {
        var lc = document.getElementById("live-channels");
        if (!lc || lc.childElementCount === 0) renderLiveChannels();
        var lk = document.getElementById("live-categories");
        if (!lk || lk.childElementCount === 0) renderLiveCategories();
    }
    var tab = state.tab;
    if (tab === "movies" && state.vodMovies && state.vodMovies.length) {
        var mg = document.getElementById("movies-grid");
        /* Zellen-Render waehrend Verdeckung, wenn Zellen existieren aber 0 px hoch
           sind (Render-Lauf waehrend die Seite versteckt war). */
        var mZ = mg ? mg.querySelector(".grid-item") : null;
        if (!mg || !mg.childElementCount || !mZ || mZ.offsetHeight === 0) renderMovies();
    }
    if (tab === "series" && state.seriesShows && state.seriesShows.length) {
        var sg = document.getElementById("series-grid");
        /* wie movies - 0-px-Zellen erkennen und neu rendern. */
        var sZ = sg ? sg.querySelector(".grid-item") : null;
        if (!sg || !sg.childElementCount || !sZ || sZ.offsetHeight === 0) renderSeries();
    }
    if (tab === "epg") {
        var eg = document.getElementById("epg-grid");
        var leer = !eg || eg.childElementCount === 0;
        if (state.xmltv) { if (leer) renderEpg(); }
        else if (leer) {
            eg.innerHTML = '<div class="epg-empty">EPG-Daten werden geladen…</div>';
            loadXmltv().then(renderEpg).catch(function () { renderEpg(); });
        }
    }
}

function memGuardStart() {
    if (state.memguard.timer) return;
    state.memguard.timer = setInterval(memguardTick, 10000);
}

/* =====================================================================
 *  Sofort-Start-Cache (v1.3.1) — IndexedDB
 *
 *  SIPTV-Gefuehl: Beim zweiten Start ist die Senderliste SOFORT da. Wir
 *  tun genau das: nach jedem erfolgreichen Laden landen Sender und
 *  Kategorien in IndexedDB. Beim Start steht die UI aus dem Cache,
 *  das Netz frischt im Hintergrund nach; gerenderte Listen werden
 *  lautlos neu gezeichnet (Fokus und Scrollposition bleiben erhalten).
 * ===================================================================== */

/* 1.5.214: EINE geteilte Verbindung statt einer neuen pro Zugriff. Vorher
   oeffnete jeder idbSet/idbHolen eine eigene Verbindung und schloss sie nie -
   deleteDatabase lief deshalb in onblocked und der Knopf "Cache leeren"
   meldete Erfolg, ohne etwas zu loeschen. */
var idbDb = null;

function idbKasse() {
    if (idbDb) return Promise.resolve(idbDb);
    return new Promise(function (res, rej) {
        var rq = indexedDB.open("smartys-cache", 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore("kv"); };
        rq.onsuccess = function () { idbDb = rq.result; res(idbDb); };
        rq.onerror = function () { rej(rq.error); };
    });
}
function idbSet(key, wert) {
    return idbKasse().then(function (db) {
        return new Promise(function (res, rej) {
            var tx = db.transaction("kv", "readwrite");
            tx.objectStore("kv").put(wert, key);
            tx.oncomplete = res;
            tx.onerror = function () { rej(tx.error); };
        });
    }).catch(function () {});
}
function idbHolen(key) {
    return idbKasse().then(function (db) {
        return new Promise(function (res, rej) {
            var rq = db.transaction("kv").objectStore("kv").get(key);
            rq.onsuccess = function () { res(rq.result || null); };
            rq.onerror = function () { rej(rq.error); };
        });
    }).catch(function () { return null; });
}

function cacheKey() {
    var p = primaryProvider();
    return "lines|" + (p ? (p.server_url || "") + "|" + p.username : "none");
}

function cacheSpeichern() {
    try {
        idbSet(cacheKey(), {
            at: Date.now(),
            channels: state.channels,
            categories: state.categories,
            vodCategories: state.vodCategories,
            seriesCategories: state.seriesCategories
        });
    } catch (e) {}
}

/* UI aus dem Cache fuellen. true = gueltige Daten lagen vor. */
function cacheLaden() {
    return idbHolen(cacheKey()).then(function (c) {
        if (!c || !c.channels || !c.channels.length) return false;
        state.channels = c.channels;
        state.categories = c.categories || [];
        state.vodCategories = c.vodCategories || [];
        state.seriesCategories = c.seriesCategories || [];
        var cnt = document.getElementById("live-count");
        if (cnt) cnt.textContent = state.channels.length + " Sender";
        renderLiveCategories();
        renderLiveChannels();
        return true;
    });
}

/* =====================================================================
 *  Zap-Prefetch (v1.3.1)
 *
 *  Wenn der Fokus auf einem Sender ruht (der Finger schwebt kurz ueber
 *  OK), holen wir die erste Playlist schon an. Der Anbieter startet
 *  seinen Stream-Prozess und der TCP-Weg ist warm - beim Klick ist das
 *  Bild dann deutlich frueher da. Abbruch nach den ersten Bytes, damit
 *  kein echter Datenstrom laeuft.
 * ===================================================================== */

var zapVor = { timer: null, xhr: null, sid: null, notTimer: null };

function zapPrefetchAbort() {
    if (zapVor.timer) { clearTimeout(zapVor.timer); zapVor.timer = null; }
    if (zapVor.notTimer) { clearTimeout(zapVor.notTimer); zapVor.notTimer = null; }
    if (zapVor.xhr) { try { zapVor.xhr.abort(); } catch (e) {} zapVor.xhr = null; }
    /* 1.5.214: Merker loeschen, sonst gilt der Sender nach einem Abbruch
       fuer den Rest der Sitzung als "schon angewaehrmt". */
    zapVor.sid = null;
}

function zapPrefetch(sid) {
    var idx = state.chansIdx[String(sid)];
    if (idx === undefined) return;
    var ch = state.visibleChans[idx];
    if (!ch || zapVor.sid === String(sid)) return;
    /* Warm-Up oeffnet eine ZWEITE Verbindung zum Anbieter. Bei
     * max_connections=1 kappt das den laufenden Stream (Film stirbt nach
     * 20-40 s). Deshalb nur warmlaufen, wenn nichts laeuft. */
    if (state.currentPlayback) return;
    zapPrefetchAbort();
    zapVor.timer = setTimeout(function () {
        zapVor.timer = null;
        /* 1.5.214: Bedingung im Callback erneut - zwischen Fokus und Timer
           kann die Wiedergabe starten (OK direkt danach). Bisher lief der
           Prefetch dann trotzdem und kappte den gerade gestarteten Stream. */
        if (state.currentPlayback) return;
        zapVor.sid = String(sid);
        var x = new XMLHttpRequest();
        zapVor.xhr = x;
        try { x.responseType = "arraybuffer"; } catch (e0) {}
        x.timeout = 6000;
        x.onprogress = function () {
            /* 1.5.214: nicht responseText auswerten (materialisiert bei einem
               Videostrom Binärdaten als String) - die geladenen Bytes genuegen. */
            if (x.response && x.response.byteLength > 300) {
                try { x.abort(); } catch (e) {}
                zapVor.xhr = null;
            }
        };
        /* Nach 6 s aufraeumen, auch wenn der Server schlaeft. */
        zapVor.notTimer = setTimeout(function () {
            zapVor.notTimer = null;
            if (zapVor.xhr === x) { try { x.abort(); } catch (e) {} zapVor.xhr = null; }
        }, 6000);
        try { x.open("GET", ch.__demoUrl || liveUrl(ch.stream_id, ch.__pi || 0)); x.send(); } catch (e) {}
    }, 220);
}

function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function htmlDecode(s) {
    return String(s).replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'");
}

/* =====================================================================
 *  Init
 * ===================================================================== */

function init() {
    /* 1.5.214: Sperre gegen Doppel-Init. Laeuft init zweimal (doppeltes
       DOMContentLoaded, Seiten-Neuausfuehrung ohne Reload), wurden bisher
       ALLE Tastenhandler ein zweites Mal gebunden - jede Taste doppelt
       verarbeitet, jeder Sprung doppelt. */
    if (state.__initDone) return;
    state.__initDone = true;
    /* Identität EINMAL asynchron ermitteln (Plattform-APIs) — der komplette
     * App-Start (startFlow und damit alle Views) hängt daran, damit Pairing-
     * Anzeige/QR und die AAD-gebundene Entschlüsselung nie eine leere ID sehen. */
    state.lang = lsGet("lang", "") || (typeof i18nErkennen === "function" ? i18nErkennen() : "de");
    try { document.documentElement.setAttribute("lang", state.lang); } catch (e) {}
    if (typeof i18nApply === "function") setTimeout(i18nApply, 30);
    ensureIdentity().then(function () {
        startFlow();
        /* Jellyfin-Auto-Reconnect: wenn Token weg (z.B. harter Neustart),
           mit gesicherten Zugangsdaten leise neu anmelden. */
        setTimeout(function () {
            try {
                if (jfToken()) return;
                var base = jfBase();
                var user = lsGet("jfauto_user", "") || lsGet("jfname", "");
                var pw = lsGet("jfauto_pw", "");
                if (!base || !user || !pw) return;
                jfAnmelden(base, user, pw).catch(function () {});
            } catch (e) {}
        }, 2500);
    }).catch(function (eId) {
        /* 1.5.214: Ohne diesen Zweig blieb bei einem Fehler der Identitaets-
           ermittlung der Schirm schwarz - ohne Konsole am TV unsichtbar. */
        try { telNow("INIT-ID-FEHLER " + (eId && eId.message ? eId.message : eId)); } catch (x) {}
        try { startFlow(); } catch (x2) {}
    });

    document.getElementById("btn-pair").onclick = doPair;
    var __lnBtn = document.getElementById("btn-lang");
    if (__lnBtn) __lnBtn.onclick = sprachPickerOeffnen;
    /* Tizen: Jellyfin ist eine eigene Seite - "Suchen"/"Anmelden" in den
       Einstellungen oeffnen sie, statt Felder ins lange Menue zu stopfen. */
    var __jfOpen = document.getElementById("btn-jf-open");
    if (__jfOpen) __jfOpen.onclick = jfSeiteOeffnen;
    var __camSu2 = document.getElementById("btn-cam-suchen2");
    if (__camSu2) __camSu2.onclick = camSuchen2;
    var __camSet2 = document.getElementById("btn-cam-setup2");
    if (__camSet2) __camSet2.onclick = camSetup2;
    var __camOpen = document.getElementById("btn-cam-open");
    if (__camOpen) __camOpen.onclick = camSeiteOeffnen;
    var __jfScan = document.getElementById("btn-jfscan");
    if (__jfScan) __jfScan.onclick = jfSeiteOeffnen;
    var __jfLogin = document.getElementById("btn-jflogin");
    if (__jfLogin) __jfLogin.onclick = jfSeiteOeffnen;

    
    function camSeiteOeffnen() {
        if (typeof tel1 === "function") tel1("CAMSEITE oeffnen, view=" + !!document.getElementById("view-cameras"));
        var sEl = document.getElementById("cam-in-server");
        var uEl = document.getElementById("cam-in-user");
        var mEl = document.getElementById("cam-msg2");
        if (sEl && !sEl.value) sEl.value = lsGet("camserver", "") || "";
        if (uEl && !uEl.value) uEl.value = lsGet("camuser", "") || "";
        var nEl = document.getElementById("cam-in-netz");
        if (nEl && !nEl.value) nEl.value = lsGet("camnetz", "") || "192.168.1.";
        if (mEl) { mEl.textContent = "Bereit zur Einrichtung"; mEl.style.color = "#8FA3C8"; }
        show("view-cameras");
    }

    

    function camNetzPrefix() {
        var el = document.getElementById("cam-in-netz");
        var v = el ? String(el.value || "").trim() : "";
        if (!v) v = lsGet("camnetz", "") || "192.168.1.";
        /* 192.168.1.  |  192.168.1  |  192.168.1.0/24  -> immer "192.168.1." */
        v = v.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.0$/, ".");
        if (!/\.$/.test(v)) v = v.replace(/\.?$/, ".");
        return v;
    }

    function camSuchen2() {
        var mEl = document.getElementById("cam-msg2");
        var praefix = camNetzPrefix();
        lsSet("camnetz", praefix);
        if (mEl) { mEl.textContent = "Suche Server in " + praefix + "0/24 …"; mEl.style.color = "#8FA3C8"; }

        var kand = (typeof camServerKandidaten === "function") ? camServerKandidaten() : [];
        if (!kand.length) {
            if (mEl) { mEl.textContent = "Keine Suchprofile vorhanden."; mEl.style.color = "#E5484D"; }
            return;
        }
        var treffer = [], idx = 1, abbruch = false;

        function runde() {
            if (abbruch) return;
            var batch = [];
            for (var b = 0; b < 24 && idx <= 254; b++) {
                var host = praefix + (idx++);
                kand.forEach(function (k) {
                    batch.push(camProbe(host, k, 650).then(function (r) {
                        if (r && !abbruch) { treffer.push(r); abbruch = true; }
                    }));
                });
            }
            if (!batch.length) { fertig(); return; }
            Promise.all(batch).then(function () {
                if (abbruch) return fertig();
                runde();
            }).catch(function () { fertig(); });
        }

        function fertig() {
            abbruch = true;
            if (!treffer.length) {
                if (mEl) { mEl.textContent = "Kein Server in " + praefix + "0/24 gefunden. Adresse von Hand eingeben."; mEl.style.color = "#E5484D"; }
                return;
            }
            var t = treffer[0];
            var sEl = document.getElementById("cam-in-server");
            if (sEl) sEl.value = t.base;
            /* Adresse dauerhaft merken, aber NICHT renderSettings() - das springt ins Menü zurück. */
            lsSet("camserver", t.base);
            if (mEl) {
                mEl.textContent = "Gefunden: " + (t.art || "Server") + " auf " + t.ip + " (Port " + t.port + ")";
                mEl.style.color = "#3FB950";
            }
        }

        runde();
    }

    function camSetup2() {
        var s = document.getElementById("cam-in-server") ? document.getElementById("cam-in-server").value.trim() : "";
        var u = document.getElementById("cam-in-user") ? document.getElementById("cam-in-user").value.trim() : "";
        var p = document.getElementById("cam-in-pass") ? document.getElementById("cam-in-pass").value : "";
        var mEl = document.getElementById("cam-msg2");
        if (!s) {
            if (mEl) { mEl.textContent = "Server-Adresse angeben."; mEl.style.color = "#E5484D"; }
            return;
        }
        try {
            lsSet("camserver", s.replace(/\/+$/, ""));
            lsSet("camuser", u);
            lsSet("campass", p);
            lsSet("camnetz", camNetzPrefix());
            if (mEl) { mEl.textContent = "Gespeichert — lade Kameras von " + s + " …"; mEl.style.color = "#8FA3C8"; }
            if (typeof camServerLaden === "function") {
                camServerLaden().then(function () {
                    var n = (typeof camListe === "function") ? camListe().length : 0;
                    if (typeof renderCamGrid === "function") renderCamGrid();
                    if (typeof tabsAnpassen === "function") tabsAnpassen();
                    var st = document.getElementById("camserver-status");
                    if (st) st.textContent = n ? (n + " Kameras") : "keine Kameras";
                    if (mEl) {
                        mEl.textContent = n ? ("Verbunden — " + n + " Kameras geladen") : "Verbunden, aber keine Kameras gefunden";
                        mEl.style.color = n ? "#3FB950" : "#E5484D";
                    }
                }).catch(function () {
                    if (mEl) { mEl.textContent = "Server gespeichert, Laden fehlgeschlagen"; mEl.style.color = "#E5484D"; }
                });
            } else if (mEl) { mEl.textContent = "Gespeichert: " + s; mEl.style.color = "#3FB950"; }
        } catch (eCS) {
            if (mEl) { mEl.textContent = "Speichern fehlgeschlagen: " + eCS.message; mEl.style.color = "#E5484D"; }
        }
    }

    function jfSeiteOeffnen() {
        if (typeof tel1 === "function") tel1("JFSEITE oeffnen, view=" + !!document.getElementById("view-jellyfin"));
        var sEl = document.getElementById("jf-in-server");
        var uEl = document.getElementById("jf-in-user");
        var mEl = document.getElementById("jf-msg2");
        if (sEl && !sEl.value) sEl.value = jfBase() || "";
        if (uEl && !uEl.value) uEl.value = lsGet("jfname", "") || "";
        if (mEl) { mEl.textContent = jfToken() ? ("Angemeldet als " + (lsGet("jfname", "") || "—")) : "Noch nicht angemeldet"; mEl.style.color = jfToken() ? "#3FB950" : "#8FA3C8"; }
        show("view-jellyfin");
        jfQrZeigen();
    }

    function jfQrZeigen() {
        var wrap = document.getElementById("jf-qr-wrap");
        var hin = document.getElementById("jf-qr-hinweis");
        if (!wrap || !hin) return;
        wrap.innerHTML = ""; wrap.style.display = "none";
        /* webOS fuhr fuer die Handy-Eingabe einen lokalen HTTP-Server auf
           Port 8080 (qrwebPoll). Tizen kann keinen Server starten - deshalb
           gibt es hier keinen QR, sondern den klaren Hinweis. */
        var hatServer = false;
        try { hatServer = (typeof qrwebEin === "function") && qrwebEin() && !!document.getElementById("qrweb-box"); } catch (eQ) {}
        if (!hatServer) {
            hin.textContent = "Handy-Eingabe ist auf Tizen nicht möglich (die App kann keinen lokalen Server starten). Bitte Server, Benutzer und Passwort hier eintippen.";
            hin.style.color = "#8FA3C8";
            return;
        }
        hin.textContent = "QR scannen und am Handy eingeben:";
        qrwebIp(function (ip) {
            if (!ip) { hin.textContent = "Keine Netzwerkadresse gefunden."; return; }
            wrap.style.display = "block";
            try { qrwebQr("http://" + ip + ":8080/", wrap); } catch (eQ2) {}
        });
    }

    var __jfSu2 = document.getElementById("btn-jf-suchen2");
    if (__jfSu2) __jfSu2.onclick = function () {
        var mEl = document.getElementById("jf-msg2");
        if (mEl) { mEl.textContent = "Suche Jellyfin-Server im Netz…"; mEl.style.color = "#8FA3C8"; }
        jfSuchen().then(function (liste) {
            if (!liste || !liste.length) {
                if (mEl) { mEl.textContent = "Kein Server gefunden — Adresse von Hand eingeben."; mEl.style.color = "#E5484D"; }
                return;
            }
            var sEl = document.getElementById("jf-in-server");
            if (sEl && liste[0]) sEl.value = String(liste[0]).replace(/\/+$/, "");
            if (mEl) { mEl.textContent = (liste.length === 1 ? "Server gefunden" : liste.length + " Server gefunden") + " — jetzt anmelden"; mEl.style.color = "#3FB950"; }
        }).catch(function () {
            if (mEl) { mEl.textContent = "Suche fehlgeschlagen — Adresse von Hand eingeben."; mEl.style.color = "#E5484D"; }
        });
    };

    var __jfBack = document.getElementById("btn-jf-back");
    if (__jfBack) __jfBack.onclick = function () { show("view-settings"); };
    var __camBack = document.getElementById("btn-cam-back");
    if (__camBack) __camBack.onclick = function () { show("view-settings"); };
    /* Tizen: Eingabe direkt am TV (webOS-Variante hatte nur den QR-Weg). */
    var __jfL2 = document.getElementById("btn-jf-login2");
    if (__jfL2) __jfL2.onclick = function () {
        var sEl = document.getElementById("jf-in-server");
        var uEl = document.getElementById("jf-in-user");
        var pEl = document.getElementById("jf-in-pass");
        var mEl = document.getElementById("jf-msg2");
        var s = ((sEl && sEl.value) || "").trim() || jfBase();
        var u = ((uEl && uEl.value) || "").trim();
        var p = (pEl && pEl.value) || "";
        if (s && s.indexOf("http") !== 0) s = "http://" + s;
        s = s.replace(/\/+$/, "");
        if (!s || !u) {
            if (mEl) { mEl.textContent = "Server und Benutzer angeben"; mEl.style.color = "#E5484D"; }
            return;
        }
        if (mEl) { mEl.textContent = "Melde an…"; mEl.style.color = "#8FA3C8"; }
        jfAnmelden(s, u, p).then(function (o) {
            if (mEl) { mEl.textContent = "Angemeldet als " + ((o.User && o.User.Name) || u); mEl.style.color = "#3FB950"; }
            if (pEl) pEl.value = "";
            jfAnzeigen();
        }).catch(function (err) {
            if (mEl) { mEl.textContent = (err && err.message) || "Anmeldung fehlgeschlagen"; mEl.style.color = "#E5484D"; }
        });
    };
    /* Formular vorbefuellen */
    (function () {
        var sEl = document.getElementById("jf-in-server");
        var uEl = document.getElementById("jf-in-user");
        if (sEl && !sEl.value) sEl.value = jfBase() || "";
        if (uEl && !uEl.value) uEl.value = lsGet("jfname", "") || "";
    })();
    var __jfQr = document.getElementById("btn-jf-qr");
    if (__jfQr) __jfQr.onclick = function () {
        lsSet("qrweb", "ein"); qrwebPoll(); jfAnzeigen();
        qrwebAnzeigen();
        qrwebHinweis("Jellyfin: Benutzer und Passwort am Handy eingeben");
    };
    var __jfAus = document.getElementById("btn-jf-abmelden");
    if (__jfAus) __jfAus.onclick = function () {
        lsSet("jftoken", ""); lsSet("jfuser", ""); lsSet("jfname", "");
        jfAnzeigen();
    };
    var __csScan = document.getElementById("btn-camscan");
    if (__csScan) __csScan.onclick = camServerSuchen;
    var __csBtn = document.getElementById("btn-camserver");
    if (__csBtn) __csBtn.onclick = function () {
        lsSet("qrweb", "ein");
        qrwebPoll();
        renderSettings();
        qrwebAnzeigen();
        qrwebHinweis(T("Am Handy öffnen — Suchbegriffe, Playlist- und EPG-Adressen tippen:"));
    };
    var __qwBtn = document.getElementById("btn-qrweb");
    if (__qwBtn) __qwBtn.onclick = qrwebUmschalten;
    if (qrwebEin()) { qrwebPoll(); }
    var __btnDemo = document.getElementById("btn-demo");
    if (__btnDemo) __btnDemo.onclick = startDemo;

    /* v1.5.52: Quellen-Schalter in den Einstellungen */
    [["btn-src-firmen", "src_firmen"], ["btn-src-frei", "src_frei"],
     ["btn-src-streams", "src_streams"]].forEach(function (p) {
        var b = document.getElementById(p[0]);
        if (b) b.onclick = function () { quelleUmschalten(p[1]); };
    });

    /* v1.5.53: Quellen-Schalter direkt in der Kamera-Wand — umschalten und
       die Wand sofort neu aufbauen (sonst bleibt die alte Kachelliste stehen). */
    [["btn-wall-src-firmen", "src_firmen"], ["btn-wall-src-frei", "src_frei"],
     ["btn-wall-src-streams", "src_streams"]].forEach(function (p) {
        var b = document.getElementById(p[0]);
        if (b) b.onclick = function () {
            quelleUmschalten(p[1]);
            wandSchalterZeichnen();
            if (state.camWall) wandZeichnen();
        };
    });

    /* v1.5.54: Raster-Knopf in der Wand */
    var __btnRaster = document.getElementById("btn-wall-raster");
    if (__btnRaster) __btnRaster.onclick = function () {
        if (state.wandRaster) { wandRasterStopp(); __btnRaster.classList.remove("aktiv"); }
        else { wandRasterStarten(); __btnRaster.classList.add("aktiv"); }
    };

    /* v1.5.53: Programm (EPG) ist kein eigener Reiter mehr — Knopf in Live-TV */
    var __btnEpg = document.getElementById("btn-epg");
    if (__btnEpg) __btnEpg.onclick = function () { activateTab("epg"); };
    var __btnEpgBack = document.getElementById("btn-epg-back");
    if (__btnEpgBack) __btnEpgBack.onclick = function () { activateTab("live"); };

    /* v1.5.52: Kamera-Wand — Knopf im Kamera-Tab, Knopf und
       Zurueck-Taste als Rueckweg, Spalten 1-4 in der Kopfzeile. */
    var __wallBtn = document.getElementById("btn-cam-wall");
    if (__wallBtn) __wallBtn.onclick = wandOeffnen;
    var __wallBack = document.getElementById("btn-wall-back");
    if (__wallBack) __wallBack.onclick = wandSchliessen;
    document.querySelectorAll("#cam-wall .wall-col").forEach(function (b) {
        b.onclick = function () { wandSpalten(b.getAttribute("data-cols")); };
    });
    quellenSchalterAnwenden();
    /* Kachelhoehe haengt am Restplatz — bei Groessenaenderung neu rechnen. */
    var __wandResize = null;
    window.addEventListener("resize", function () {
        if (!state.camWall) return;
        clearTimeout(__wandResize);
        __wandResize = setTimeout(function () { if (state.camWall) wandZeichnen(); }, 400);
    });

    // v1.1.0: Sicherheits-PW Unlock
    document.getElementById("btn-unlock").onclick = doUnlock;
    document.getElementById("btn-unlock-back").onclick = function () { show("view-pairing"); };
    document.getElementById("unlock-input").addEventListener("keyup", function (e) {
        if (e.keyCode === 13 || e.keyCode === 14) doUnlock();
    });

    document.getElementById("btn-logout").onclick = function () {
        lsDel("providers_json"); lsDel("token");
        state.providers = []; state.token = null;
        show("view-pairing");
    };
    /* Cache & EPG neu laden (v1.5.203) */
    var btnCache = document.getElementById("btn-cache-clear");
    if (btnCache) btnCache.onclick = function () {
        btnCache.textContent = "Lösche…";
        btnCache.disabled = true;
        /* 1. EPG und Listen im Speicher verwerfen */
        state.xmltv = null;
        state.channels = []; state.categories = [];
        state.vodMovies = []; state.vodCategories = [];
        state.seriesShows = []; state.seriesCategories = [];
        state.selectedSeriesCat = null; state.selectedMovieCat = null;
        /* 2. IndexedDB leeren - 1.5.214: erst die geteilte Verbindung
           schliessen, sonst blockiert das Loeschen und die alten Daten
           landen beim naechsten Start wieder in der Liste. */
        function loescheIdb(cb2) {
            try {
                if (idbDb) { try { idbDb.close(); } catch (eC) {} idbDb = null; }
                var rq = indexedDB.deleteDatabase("smartys-cache");
                var fertig = false;
                var weiter = function () { if (fertig) return; fertig = true; cb2(); };
                rq.onsuccess = weiter;
                rq.onerror = weiter;
                rq.onblocked = weiter;
                setTimeout(weiter, 2500);
            } catch (e) { cb2(); }
        }
        loescheIdb(function () {
            /* 3. Neu laden */
            show("view-loading");
            loadAll().then(function () {
                show("view-home");
                if (state.tab === "series") loadSeries().then(renderSeries).catch(function(){});
                else if (state.tab === "movies") loadVod().then(renderMovies).catch(function(){});
                loadXmltv().catch(function(){});
                btnCache.textContent = "Cache leeren";
                btnCache.disabled = false;
            }).catch(function () {
                show("view-home");
                btnCache.textContent = "Cache leeren";
                btnCache.disabled = false;
            });
        });
    };
    document.getElementById("btn-back").onclick = function () {
        stopPlayback();
        show("view-home");
    };
    screenSaverWaechter();
    document.getElementById("btn-settings").onclick = renderSettings;
    document.getElementById("btn-settings-back").onclick = function () { show("view-home"); };
    memGuardStart();
    var btnLine = document.getElementById("btn-line");
    if (btnLine) {
        btnLine.onclick = function () {
            var provs = state.providers || [];
            if (provs.length < 2) return;
            lsSet("active_line", (activeLineIdx() + 1) % provs.length);
            renderSettings();
            loadAll();     /* erst jetzt wird die andere Leitung geladen */
        };
    }
    document.getElementById("btn-profile").onclick = function () { show("view-profiles"); renderProfiles(); };
    var __pb = document.getElementById("btn-profiles-back");
    if (__pb) __pb.onclick = function () {
        if (state.token && (state.providers || []).length) { show("view-home"); return; }
        try { if (window.tizen && tizen.application) tizen.application.getCurrentApplication().exit(); } catch (ePB) {}
    };

    /* v1.5.0: Gruppen, Vorschau, IMDb-Zusatzinfos */
    document.getElementById("btn-groups").onclick = function () { openGroups("live"); };
    document.getElementById("btn-groups-back").onclick = function () { renderSettings(); };
    document.getElementById("btn-pv").onclick = function () {
        lsSet("vorschau", vorschauEin() ? "aus" : "ein");
        if (!vorschauEin()) pvStop();
        renderSettings();
    };
    document.getElementById("btn-nums").onclick = function () {
        lsSet(profileScope("zeige_nums"), nummernEin() ? "aus" : "ein");
        renderSettings();
        if (typeof renderLiveChannels === "function") renderLiveChannels();
    };
    document.getElementById("btn-imdb").onclick = function () {
        lsSet("imdbinfo", lsGet("imdbinfo", "ein") === "ein" ? "aus" : "ein");
        renderSettings();
    };
    document.getElementById("btn-grp-all").onclick = grpAllesMarkieren;
    document.getElementById("btn-grp-apply").onclick = grpAnwenden;
    document.getElementById("btn-grp-hideall").onclick = grpAllesAusblenden;
    document.getElementById("btn-grp-multi").onclick = function () {
        /* Startet mit dem IST-Zustand: nach "Alles ausblenden" nichts
           markiert (Gruppen markieren = die zeigen), nach GELB alles
           markiert (abwaehlen was weg). BLAU wendet an. */
        var prefs = makeCatPrefs(state.gScope);
        var cs = gSourceCats(state.gScope);
        menuState.marked = cs.filter(function (c) { return !prefs.isHidden(c.category_id); })
            .map(function (c) { return c.category_id; });
        openCatMenu(state.gScope, cs[0], 1);
    };
    document.getElementById("btn-grp-show").onclick = grpAlleEinblenden;
    document.getElementById("btn-grp-num").onclick = function () {
        makeCatPrefs(state.gScope).setSortMode("num"); grpSortieren();
    };
    document.getElementById("btn-grp-name").onclick = function () {
        makeCatPrefs(state.gScope).setSortMode("name"); grpSortieren();
    };   /* A–Z */
    document.getElementById("btn-grp-man").onclick = function () {
        makeCatPrefs(state.gScope).setSortMode("manual"); grpSortieren();
    };
    /* 1.5.59: Listen-Sortierung der Filme/Serien (nur dort sichtbar) */
    document.getElementById("btn-grp-listsort").onclick = function () {
        var s = state.gScope;
        if (s === "live") return;
        vodSetSortMode(s, vodSortMode(s) === "name" ? "num" : "name");
        grpSortieren();
    };
    document.querySelectorAll("#grp-scopes .grp-nav").forEach(function (b) {
        b.onclick = function () { openGroups(b.getAttribute("data-scope")); };
    });
    pvFehlerInit();

    /* Gruppen-Navigation: Hoch/Runter ueber Zonen (globaler
       Handler kennt bislang nur die Home-Ansichten). */
    window.grpZonen = function () {
        var vis = function (sel) {
            return Array.prototype.slice.call(document.querySelectorAll(sel)).filter(function (e) {
                return e.offsetParent !== null;
            });
        };
        return [
            vis("#grp-scopes .grp-nav"),
            vis("#grp-actions .grp-nav"),
            vis("#grp-list .grp-row")
        ];
    };
    /* VERTIKAL in der Gruppen-Verwaltung: Zonen-Reihenfolge
       Bereiche -> Werkzeug-Knoepfe -> Gruppenliste. IN der Liste bewegt
       Hoch/Runter die Zeilen (das war kaputt: vor 1.5.5 hielt der Fokus
       bei jeder Aktion in der obersten Zeile - genau "kann mit dem
       Steuerkreuz nicht durch die Gruppen gehen"). UP aus der
       Listen-Oberzeile ueber in die Knopf-Reihe. */
    window.navGrp = function (delta) {
        var z = grpZonen();
        var ae = document.activeElement;
        var zi = -1, pos = -1;
        for (var q = 0; q < z.length; q++) {
            var i = z[q].indexOf(ae);
            if (i >= 0) { zi = q; pos = i; break; }
        }
        if (zi < 0) { fokusSetzen(z[2][0] || z[1][0] || z[0][0]); return true; }
        if (zi === 2) {
            var nRow = pos + delta;
            if (nRow >= 0 && nRow < z[2].length) { fokusSetzen(z[2][nRow]); return true; }
            if (nRow < 0 && z[1].length) { fokusSetzen(z[1][0]); return true; }
            return true;
        }
        var ziel = z[zi + delta];
        if (ziel && ziel.length) { fokusSetzen(ziel[pos < ziel.length ? pos : 0]); return true; }
        if (zi === 1 && delta > 0 && z[2].length) { fokusSetzen(z[2][0]); return true; }
        return true;
    };

    /* 1.5.6: EINSTELLUNGEN — die Ansicht hatte bislang weder
       Initialfokus noch Hoch/Runter (LEFT/RIGHT war bewusst still). Der
       Nutzer stand im Nichts ("keine fokus ... kann es nicht bedienen").
       navSettings läuft die aktionierbaren Elemente (Öffnen/Umschalten/
       Zurück/PIN) linear im DOM ab, scrollIntoView inklusive. */
    window.navSettings = function (delta, gruppe) {
        var rows = fokusListe(gruppe || "settings");
        if (!rows.length) return true;
        var i = rows.indexOf(document.activeElement);
        if (i < 0) { fokusSetzen(rows[0]); return true; }
        var n = i + delta;
        if (n >= 0 && n < rows.length) fokusSetzen(rows[n]);
        return true;
    };
    /* HORIZONTAL: innerhalb der Knopf-Zeilen (Scopes, Werkzeuge); in der
       Gruppenliste ist links/rechts untaetig - die Liste ist einspaltig
       und der Fokus haengt sonst falsch weiter. */
    window.navGrpX = function (delta) {
        var z = grpZonen();
        var ae = document.activeElement;
        for (var q = 0; q < z.length; q++) {
            var i = z[q].indexOf(ae);
            if (i < 0) continue;
            if (q === 2) return true;   /* Gruppenliste: einspaltig */
            var n = i + delta;
            if (n >= 0 && n < z[q].length) fokusSetzen(z[q][n]);
            return true;
        }
        return true;
    };


    /* Farbtasten + Menü-Taste in der GRUPPEN-Verwaltung (view-groups):
       GELB alles markieren, BLAU nur markierte zeigen, GRÜN/ROT
       Gruppe hoch/runter (Modus "manual"), MENÜ = Einzeln-Menü
       (Umbenennen, Sortier-Zyklus, Einzeln ausblenden). */
    document.addEventListener("keydown", function (e) {
        if (state.currentView !== "view-groups") return;
        var row = document.activeElement && document.activeElement.classList &&
            document.activeElement.classList.contains("grp-row") ? document.activeElement : null;
        var scope = state.gScope;
        var prefs = makeCatPrefs(scope);
        var cats = gSourceCats(scope);
        if (e.keyCode === 405) { e.preventDefault(); grpAllesMarkieren(); return; }
        if (e.keyCode === 406) { e.preventDefault(); grpAnwenden(); return; }
        if (row) {
            var gid = row.getAttribute("data-gid");
            var catObj = null;
            for (var z = 0; z < cats.length; z++) if (String(cats[z].category_id) === String(gid)) { catObj = cats[z]; break; }
            if (!catObj) return;
            if (e.keyCode === 409) { e.preventDefault(); prefs.moveUp(catObj.category_id, cats); renderGroups(); }
            else if (e.keyCode === 403) { e.preventDefault(); prefs.moveDown(catObj.category_id, cats); renderGroups(); }
            else if (e.keyCode === 13 || e.keyCode === 29443) {
                /* 1.5.5: OK = markieren/abwaehlen (sofort gespeichert).
                   Kein Halten, kein Menue - die Original-Fernbedienung
                   sendet kein key-repeat, und Verwalten laeuft ueber
                   Mehrfach-Markieren bzw. den Workflow-Knoepfen. */
                if (e.repeat) { e.preventDefault(); return; }
                e.preventDefault();
                row.click();
            }
        }
    }, true);

    document.getElementById("btn-pin-set").onclick = function () {
        document.getElementById("pin-form").classList.toggle("hidden");
    };
    document.getElementById("btn-pin-cancel").onclick = function () {
        document.getElementById("pin-form").classList.add("hidden");
    };
    document.getElementById("btn-pin-save").onclick = function () {
        var a = document.getElementById("pin-input").value;
        var b = document.getElementById("pin-confirm").value;
        var msg = document.getElementById("pin-msg");
        if (a.length < 4) { msg.textContent = "PIN muss mindestens 4 Ziffern haben"; msg.className = "msg error"; return; }
        if (a !== b) { msg.textContent = "PINs stimmen nicht überein"; msg.className = "msg error"; return; }
        setPin(a, function () { msg.textContent = "PIN gesetzt"; msg.className = "msg ok"; renderSettings(); });
    };

    var liveSearch = document.getElementById("live-search");
    if (liveSearch) {
        liveSearch.oninput = function () {
            state.liveQuery = this.value;
            renderLiveChannels();
        };
    }
    document.getElementById("movies-search").oninput = renderMovies;
    document.getElementById("series-search").oninput = renderSeries;

    document.querySelectorAll(".tab").forEach(function (t) {
        t.onclick = function () { activateTab(t.dataset.tab); };
    });
    var __camClose = document.getElementById("btn-cam-close");
    if (__camClose) __camClose.onclick = closeCam;
    if (typeof tabsAnpassen === "function") setTimeout(tabsAnpassen, 300);

    // webOS-Fernbedienung: Back-Taste (10009/461/27) — Overlay wird zuerst geschlossen
    document.addEventListener("keydown", function (e) {
        var isBack = e.keyCode === 10009 || e.keyCode === 461 || e.keyCode === 27 ||
            (e.key === "Backspace" && state.currentView === "view-player");
        if (isBack) {
            /* 1.5.52: die Kamera-Wand liegt als Vollbild ueber allem —
               Zurueck-Taste schliesst sie zuerst. */
            if (state.camWall) {
                try { e.preventDefault(); } catch (err) {}
                wandSchliessen();
                return;
            }
            /* v1.5.25: offener Sprachwaehler hat Vorrang */
            var __camBox = document.getElementById("cam-player");
            if (__camBox && !__camBox.classList.contains("hidden")) {
                try { e.preventDefault(); } catch (err) {}
                closeCam();
                return;
            }
            if (typeof sprachPickerSchliessen === "function" && sprachPickerSchliessen()) {
                try { e.preventDefault(); } catch (err) {}
                return;
            }
            if (document.getElementById("menu-overlay") && !document.getElementById("menu-overlay").classList.contains("hidden")) {
                closeMenu(); e.preventDefault(); return;
            }
            /* Tizen-Nachtrag: Profil-Wahl hat keinen Ausgang - Back und
               der Zurueck-Knopf fuehren zurueck ins Hauptmenue. */
            if (state.currentView === "view-set-display" || state.currentView === "view-set-content" ||
                state.currentView === "view-set-cams" || state.currentView === "view-set-system") {
                show("view-settings");
                e.preventDefault();
                return;
            }
            if (state.currentView === "view-cameras") {
                show("view-settings");
                e.preventDefault();
                return;
            }
            if (state.currentView === "view-jellyfin") {
                show("view-settings");
                e.preventDefault();
                return;
            }
            if (state.currentView === "view-jellyfin") {
                show("view-settings");
                e.preventDefault();
                return;
            }
            if (state.currentView === "view-profiles" && state.token &&
                (state.providers || []).length) {
                show("view-home");
                e.preventDefault();
                return;
            }
            if (state.currentView === "view-unlock") {
                // Unlock-View: Back = kein Provider-Zugang → Pairing
                show("view-pairing");
                e.preventDefault();
                return;
            }
            /* v1.5.53: Programm ist kein Reiter mehr — Back fuehrt nach Live-TV */
            if (state.tab === "epg" && state.currentView === "view-home") {
                activateTab("live");
                e.preventDefault();
                return;
            }
            if (state.currentView === "view-player") { stopPlayback(); show("view-home"); e.preventDefault(); }
            else if (state.currentView === "view-trailer") {
                document.getElementById("trailer-frame").src = "";
                show(state.trailerFrom || "view-home");
                e.preventDefault();
            }
            else if (state.currentView === "view-groups") { renderSettings(); e.preventDefault(); }
            else if (state.currentView === "view-movie-detail" || state.currentView === "view-series-detail" || state.currentView === "view-settings") {
                show("view-home"); e.preventDefault();
            }
        }
    });

    // Menu-Taste (LG: 275 / webOS: 10248) → Verwaltuns-Overlay
    document.addEventListener("keydown", function (e) {
        if (e.keyCode === 275 || e.keyCode === 10248 || e.keyCode === 1536 ||
            e.key === "ContextMenu" || e.key === "Unidentified" ||
            e.key === "Info" || e.key === "Settings") {
            var ok = false;
            try { ok = onMenuKey(); } catch (err) { ok = false; }
            if (ok) e.preventDefault();
        }
    });

    /* =================================================================
     *  Farbtasten in der Kategorie-Verwaltung
     *
     *  GELB schaltet die Kategorie unter dem Fokus ein/aus, BLAU schaltet
     *  alle auf einmal. Beides baute die Liste vorher NICHT neu auf, und
     *  pickCats zeigte nur die sichtbaren Kategorien - eine ausgeblendete
     *  war damit fuer immer weg. Jetzt bleibt sie sichtbar (○) und der
     *  Fokus bleibt auf der Zeile stehen, statt nach oben zu springen.
     * ================================================================= */
    window.fokusAufCat = function (catId) {
        if (!catId) return;
        var el = document.querySelector('#menu-body [data-cat-id="' + catId + '"]');
        if (el) {
            try { el.focus(); } catch (e) {}
            if (el.scrollIntoView) { try { el.scrollIntoView({ block: "nearest" }); } catch (e) {} }
        }
    };

    document.addEventListener("keydown", function (e) {
        var overlay = document.getElementById("menu-overlay");
        if (!overlay || overlay.classList.contains("hidden")) return;
        var scope = menuState.scope;
        if (scope !== "live" && scope !== "movies" && scope !== "series") return;
        if (e.keyCode !== 405 && e.keyCode !== 406) return;   /* GELB / BLAU */

        var cats = scope === "live" ? state.categories
            : (scope === "movies" ? state.vodCategories : state.seriesCategories);
        var prefs = makeCatPrefs(scope);
        var el = document.activeElement;
        var catId = el ? el.getAttribute("data-cat-id") : null;

        if (e.keyCode === 405) {
            if (!catId) return;
            e.preventDefault();
            prefs.toggle(catId);
        } else {
            e.preventDefault();
            prefs.setAllHidden(cats, !prefs.allHidden(cats));
        }
        menuRefresh();
        pickCats(scope, cats);
        window.fokusAufCat(catId);
    }, true);

    /* =================================================================
     *  Fernbedienungs-Navigation
     *
     *  webOS bewegt den Fokus NICHT selbst. Am Geraet gemessen: das
     *  Steuerkreuz liefert keydown 38/40, aber document.activeElement
     *  bleibt auf BODY. Ohne eigenes Fokus-Management ist die App nur
     *  mit der Maus der Magic Remote bedienbar - genau das war der
     *  Zustand bis 1.2.5.
     *
     *  Hoch/Runter laeuft in der aktuellen Spalte, Links/Rechts wechselt
     *  die Spalte (Tabs -> Kategorien -> Sender). Bei 370 Kategorien waere
     *  eine reine DOM-Reihenfolge unbrauchbar.
     * ================================================================= */
    window.fokusGruppe = function (el) {
        if (!el || el === document.body) return null;
        if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return "search";
        if (el.classList && el.classList.contains("search-row")) return "search";
        if (el.closest(".menu-overlay:not(.hidden)")) return "menu";
        if (el.closest(".tabs")) return "tabs";
        if (el.closest(".topbar-right")) return "topbar";
        if (el.closest("#live-categories")) return "cats";
        if (el.closest("#live-channels")) return "chans";
        if (el.closest(".sidebar")) return "vcats";
        if (el.closest(".grid")) return "grid";
        if (el.closest("#epg-grid")) return "epg";
        if (el.closest("#pane-cam")) return "cam";
        return null;
    }

    window.fokusListe = function (gruppe) {
        var sel = {
            tabs: ".tabs .tab",
            search: ".pane:not(.hidden) .search-row",
            topbar: ".topbar-right button",
            cats: "#live-categories .cat",
            chans: "#live-channels .ch",
            vcats: ".pane:not(.hidden) .sidebar .cat",
            grid: ".pane:not(.hidden) .grid-item",
            epg: "#epg-grid .epg-prog",
            cam: "#pane-cam .btn-ghost:not(.hidden), #pane-cam .cam-tile",
            settings: "#view-settings .btn-ghost:not(.hidden), #view-settings .btn-primary:not(.hidden), #view-settings .settings-btn:not(.hidden)",
            detail: "#view-movie-detail:not(.hidden) .detail-panel button, #view-series-detail:not(.hidden) .detail-layout button, #view-series-detail:not(.hidden) .episode",
            menu: ".menu-overlay:not(.hidden) .menu-btn, .menu-overlay:not(.hidden) .menu-item, .menu-overlay:not(.hidden) input"
        }[gruppe];
        if (!sel) return [];
        return Array.prototype.slice.call(document.querySelectorAll(sel)).filter(function (e) {
            return e.offsetParent !== null;
        });
    }

    window.fokusSetzen = function (el) {
        if (!el) return false;
        try { el.focus(); } catch (e) { return false; }
        if (el.scrollIntoView) { try { el.scrollIntoView({ block: "nearest" }); } catch (e) {} }
        return true;
    }

    window.ersterFokus = function () {
        var kandidaten = ["tabs", "cats", "chans", "vcats", "grid", "epg"];
        for (var i = 0; i < kandidaten.length; i++) {
            var l = fokusListe(kandidaten[i]);
            if (l.length) return fokusSetzen(l[0]);
        }
        return false;
    }

    window.navVertikal = function (delta) {
        /* 1.5.15: ein offenes Overlay (Frage/QR/Verwaltung) hat Vorrang -
           vorher griff der Detail-/Settings-Zweig und der Fokus humpelte
           hinter dem Overlay weiter. */
        var ov0 = document.getElementById("menu-overlay");
        if (ov0 && !ov0.classList.contains("hidden")) {
            var ml0 = fokusListe("menu");
            if (!ml0.length) return true;
            var mi0 = ml0.indexOf(document.activeElement);
            var zi0 = mi0 < 0 ? (delta > 0 ? 0 : ml0.length - 1) : Math.max(0, Math.min(ml0.length - 1, mi0 + delta));
            fokusSetzen(ml0[zi0]);
            return true;
        }
        if (state.currentView === "view-groups") return navGrp(delta);
        if (state.currentView === "view-settings") return navSettings(delta);   /* 1.5.6 */
        if (state.currentView === "view-movie-detail" || state.currentView === "view-series-detail")
            return navSettings(delta, "detail");   /* 1.5.9: Hero/Detal-Ansicht */
        var gruppe0 = fokusGruppe(document.activeElement);
        if (gruppe0 === "epg") return navEpg(delta, true);
        /* 1.5.1: TAB-Zeile / TOPLAST ist horizontal organisiert.
           Hoch/Runter fuehrt sofort in den INHALT (bzw. von der Topbar
           runter in die Tabs) statt zusaetzlich durch die Tab-Zeile zu
           wandern - genau das, was Smarty vermisst hat. */
        if (gruppe0 === "tabs" || gruppe0 === "topbar") {
            if (gruppe0 === "topbar" && delta < 0) delta = -1;
            /* 1.5.201: unter der Tab-Zeile liegt die Suchzeile - ein Druck
               nach unten fuehrt genau dorthin (vorher war sie nur mit dem
               Zeiger erreichbar). */
            if (gruppe0 === "tabs" && delta > 0) {
                var sl0 = fokusListe("search");
                if (sl0.length) { fokusSetzen(sl0[0]); return true; }
            }
            var ziel0 = gruppe0 === "topbar" ? "tabs"
                : (state.tab === "cam") ? "cam"
                : (state.tab === "live" || !state.tab) ? "cats" : "vcats";
            var l0 = fokusListe(ziel0);
            if (l0.length) { fokusSetzen(delta < 0 && gruppe0 === "topbar" ? l0[0] : l0[0]); return true; }
            return true;
        }
        if (gruppe0 === "chans") return navChans(delta);
        if (gruppe0 === "cam") return geoNav("#pane-cam", delta < 0 ? 38 : 40);
        if (gruppe0 === "grid") return navGrid(state.tab === "series" ? "series" : "movies", delta, true);
        var el = document.activeElement;
        var gruppe = fokusGruppe(el);
        if (!gruppe) return ersterFokus() || true;   /* true = Taste verbraucht */
        var liste = fokusListe(gruppe);
        if (!liste.length) return false;
        /* 1.5.201: die Suchzeile ist eine eigene Stufe zwischen Tab-Leiste
           und Inhalt: hoch -> Tabs, runter -> Liste. */
        if (gruppe === "search") {
            if (delta < 0) {
                fokusSetzen(document.querySelector(".tabs .tab.active") || document.querySelector(".tabs .tab"));
            } else {
                var slz = fokusListe((state.tab === "live" || !state.tab) ? "chans" : "grid");
                if (slz.length) fokusSetzen(slz[0]);
            }
            return true;
        }
        var i = liste.indexOf(el);
        if (i < 0) { fokusSetzen(delta > 0 ? liste[0] : liste[liste.length - 1]); return true; }
        var ziel = i + delta;
        if (delta < 0 && i === 0 && (gruppe === "cats" || gruppe === "vcats")) {
            var slu = fokusListe("search");
            if (slu.length) { fokusSetzen(slu[0]); return true; }
        }
        if (ziel < 0 || ziel >= liste.length) {
            /* Am Rand der Spalte: in die naechste Zeile wechseln.
               WICHTIG (1.5.1): das Suchfeld ist Absicht NICHT mehr Teil der
               Pfeil-Kette. Es liess sich per Hoch/Runter nicht mehr verlassen
               (Inputs frassen die Pfeiltasten) und Smarty sass fest.
               Das Suchfeld erreicht man NUR noch per Klick/Zeiger - und es
               hat einen eigenen Escape (Back/Hoch/Runter, siehe unten). */
            var senkrecht = {
                topbar: "tabs",
                tabs: (state.tab === "live" || !state.tab) ? "chans" : "grid",
                cats: "tabs",
                /* 1.5.13: DOWN am Zeilenende der Film/Serien-Gruppen geht
                   in das Stream-Raster, nicht in die Tab-Zeile hinauf
                   ("springt in das top menu statt in die streams"). */
                vcats: (state.tab === "live" || !state.tab) ? "tabs" : "grid"
            };
            var ng = senkrecht[gruppe];
            if (ng) {
                var nl = fokusListe(ng);
                if (nl.length) {
                    fokusSetzen(delta > 0 ? nl[0] : nl[nl.length - 1]);
                    return true;
                }
            }
            return true;
        }
        fokusSetzen(liste[ziel]);
        return true;
    }

    /* Eigene Navigation im Programm-Raster.
       Die gewoehnliche Spalten-Navigation springt linear durch die Liste
       aller Sendungen - im EPG ist das unbrauchbar: rechts/links muss
       innerhalb der Zeile wandern, hoch/runter in die Nachbarzeile bei
       aehnlicher Uhrzeit. Ausserdem fehlte "epg" in der Gruppen-Reihenfolge,
       sodass jede Pfeiltaste auf ersterFokus() (die Tabs) zurueckfiel. */
    function navEpg(delta, vertikal) {
        var a = document.activeElement;
        if (!a || !a.classList || !a.classList.contains("epg-prog")) return false;
        var zeile = a.closest ? a.closest(".epg-row") : null;
        if (!zeile) return false;
        var el = document.getElementById("epg-grid");

        if (!vertikal) {
            var progs = zeile.querySelectorAll(".epg-prog");
            var i = Array.prototype.indexOf.call(progs, a);
            var ziel = i + delta;
            if (ziel >= 0 && ziel < progs.length) { fokusSetzen(progs[ziel]); }
            return true;      /* am Zeilenrand: halten, nicht in die Tabs */
        }

        /* Vertikal: eine Zeile weiter, Sendung mit aehnlicher Startzeit.
           Ueber den Zeilenindex rechnen, nicht ueber scrollTop: nach dem
           Scrollen rendert zeichneBereich() neu und stellt die ALTE Sendung
           per data-sid wieder her - eine Suche nach "aehnliches left" fand
           dann genau diese alte Sendung und der Fokus blieb stehen. */
        var ZEILEN_H = 64;
        var reihen = state.epgRows || [];
        if (!reihen.length) return true;
        var idx = Math.round((parseFloat(zeile.style.top) || 0) / ZEILEN_H);
        var zielIdx = idx + delta;
        if (zielIdx < 0 || zielIdx >= reihen.length) return true;   /* Rand: halten */

        /* Zielzeile in den Blick bringen */
        var zielTop = zielIdx * ZEILEN_H;
        var sichtOben = el.scrollTop;
        var sichtHoehe = el.clientHeight || 900;
        if (zielTop < sichtOben + ZEILEN_H) {
            el.scrollTop = Math.max(0, zielTop - ZEILEN_H);
        } else if (zielTop > sichtOben + sichtHoehe - 2 * ZEILEN_H) {
            el.scrollTop = zielTop - sichtHoehe + 2 * ZEILEN_H;
        }
        if (el.onscroll) el.onscroll();

        /* In der Zielzeile die Sendung mit der aehnlichsten Startzeit */
        var links = parseFloat(a.style.left) || 0;
        var zielZeile = null;
        var zeilen = el.querySelectorAll(".epg-row");
        for (var z = 0; z < zeilen.length; z++) {
            if (Math.abs((parseFloat(zeilen[z].style.top) || 0) - zielTop) < 1) { zielZeile = zeilen[z]; break; }
        }
        if (!zielZeile) return true;
        var kandidaten = zielZeile.querySelectorAll(".epg-prog");
        var best = null, bestDiff = Infinity;
        for (var k = 0; k < kandidaten.length; k++) {
            var l2 = parseFloat(kandidaten[k].style.left) || 0;
            var diff = Math.abs(l2 - links);
            if (diff < bestDiff) { bestDiff = diff; best = kandidaten[k]; }
        }
        if (best) { try { best.focus(); } catch (e) {} }
        return true;
    }

    window.navHorizontal = function (delta) {
        var gruppe0 = fokusGruppe(document.activeElement);
        if (gruppe0 === "epg") return navEpg(delta, false);
        if (gruppe0 === "cam") return geoNav("#pane-cam", delta < 0 ? 37 : 39);
        /* 1.5.1: In der TAB-Zeile muss links/rechts die TABS wechseln
           (Seitenwechsel am Steuerkreuz), nicht in die Spalten springen.
           Erst am Zeilenrand wandert der Fokus in die Spalten daneben. */
        if (gruppe0 === "tabs") {
            var tl = fokusListe("tabs");
            var ti = tl.indexOf(document.activeElement);
            var tz = ti + delta;
            if (tz >= 0 && tz < tl.length) { fokusSetzen(tl[tz]); return true; }
            if (delta > 0) {
                /* 1.5.5: rechts hinter dem letzten Tab liegen die
                   Einstellungs-Buttons (Downloads | Einstellungen) - der
                   RIGHT-Lauf durchquert jetzt die komplette Topbar-Zeile
                   statt in die Gruppen-Spalte abzuknicken. */
                var tb = fokusListe("topbar");
                if (tb.length) { fokusSetzen(tb[0]); return true; }
                return true;
            }
            var sp = (state.tab === "live" || !state.tab) ? "cats" : "vcats";
            var l0 = fokusListe(sp);
            if (l0.length) { fokusSetzen(l0[0]); return true; }
            return true;
        }
        if (gruppe0 === "topbar") {
            var bl = fokusListe("topbar");
            var bi = bl.indexOf(document.activeElement);
            var bz = bi + delta;
            if (bz >= 0 && bz < bl.length) { fokusSetzen(bl[bz]); return true; }
            if (delta > 0) {
                /* 1.5.201: rechts endet die Topbar. Der fruehere Sprung ins
                   Suchfeld war wirkungslos: die Regel "Rechts verlaesst das
                   Feld" hat den Fokus im selben Tastendruck wieder auf die
                   Topbar zurueckgeholt. Die Suche haengt jetzt in der
                   Senkrechten (Tabs -> Suche -> Liste). */
                return true;
            }
            var t0 = fokusListe("tabs");
            if (t0.length) { fokusSetzen(t0[t0.length - 1]); return true; }
            return true;
        }
        /* Gruppen-Verwaltung / Einstellungen: links/rechts keine
           Spaltenwechsel - die Pfeiltasten dort sind untaetig, alles
           laeuft hoch/runter. */
        if (state.currentView === "view-groups") return navGrpX(delta);   /* 1.5.4 */
        /* 1.5.15: Overlay offen -> horizontal still (die Overlay-Knoepfe
           stehen untereinander, UP/DOWN reicht). */
        var ovx = document.getElementById("menu-overlay");
        if (ovx && !ovx.classList.contains("hidden")) return true;
        if (state.currentView === "view-movie-detail" || state.currentView === "view-series-detail") {
            /* 1.5.12: die Hero-Knoepfe liegen NEBENEINANDER - left/rechts
               laufen durch die Detail-Knopf-Zeile (vorher still - Smarty
               kam so nur auf "Abspielen" und "Zurueck"). */
            var dz = fokusListe("detail");
            var di = dz.indexOf(document.activeElement);
            if (di < 0) { if (dz.length) fokusSetzen(dz[0]); return true; }
            var dn = di + delta;
            if (dn >= 0 && dn < dz.length) fokusSetzen(dz[dn]);
            return true;
        }
        if (state.currentView === "view-settings") return true;
        if (state.currentView === "view-movie-detail" || state.currentView === "view-series-detail") return true;   /* 1.5.9 */
        if (gruppe0 === "grid") return navGrid(state.tab === "series" ? "series" : "movies", delta, false);
        var el = document.activeElement;
        var gruppe = fokusGruppe(el);
        /* 1.5.201: aus der Suchzeile nach rechts in die Topbar-Knoepfe */
        if (gruppe === "search") {
            if (delta > 0) {
                var tbs = fokusListe("topbar");
                if (tbs.length) fokusSetzen(tbs[0]);
            }
            return true;
        }
        var reihenfolge = gruppe === "menu" ? ["menu"]
            : (state.tab === "cam") ? ["tabs", "cam"]
            : (state.tab === "live" || !state.tab) ? ["tabs", "cats", "chans"]
            : ["tabs", "vcats", "grid"];
        if (gruppe === "topbar") reihenfolge = ["tabs", "topbar"];
        if (!gruppe) return ersterFokus() || true;
        var pos = reihenfolge.indexOf(gruppe);
        if (pos < 0) return ersterFokus() || true;
        for (var schritt = 1; schritt < reihenfolge.length; schritt++) {
            var p = pos + delta * schritt;
            if (p < 0 || p >= reihenfolge.length) break;
            var l = fokusListe(reihenfolge[p]);
            if (l.length) { fokusSetzen(l[0]); return true; }
        }
        return true;
    }

    document.addEventListener("keydown", function (e) {
        /* 1.5.52: Die Kamera-Wand ist eine eigene Vollbild-Ansicht — sie hat
           ihre eigene Fokus-Navigation (geometrisch, wegen der 2F-Kacheln).
           Sonst greift hier die Spalten-Navigation der Home-Ansicht. */
        if (state.camWall) {
            var kw = e.keyCode;
            if (kw === 37 || kw === 38 || kw === 39 || kw === 40) {
                e.preventDefault();
                wandNav(kw);
            }
            return;
        }
        /* 1.5.17: im Film-/Serien-Player spulen die Pfeiltasten:
           LEFT = 10 s zurueck, RIGHT = 10 s vor. Live-TV bewusst ausgenommen
           (keine feste Dauer). */
        if (state.currentView === "view-player") {
            var kp = e.keyCode;
            /* 1.5.203: Bei offenem OSD / Topbar kann mit Pfeiltaste HOCH (38)
               oder LINKS (37 im Live-TV) der "Zurück"-Knopf fokussiert werden,
               bzw. mit RUNTER (40) wieder defokussiert werden. */
            var btnB = document.getElementById("btn-back");
            var vpEl = document.getElementById("view-player");
            var uiOffen = vpEl && vpEl.classList.contains("ui-visible");

            if (uiOffen && btnB) {
                if (kp === 38 || (kp === 37 && state.currentPlayback && state.currentPlayback.kind === "live")) {
                    /* Nach oben oder links -> Zurück-Knopf anspringen */
                    btnB.focus();
                    if (typeof showOsd === "function") showOsd(8000);
                    e.preventDefault();
                    return;
                }
                if (kp === 40 && document.activeElement === btnB) {
                    /* Nach unten -> Fokus von Zurück-Knopf lösen */
                    btnB.blur();
                    e.preventDefault();
                    return;
                }
            }

            /* Medientasten steuern die Wiedergabe */
            if (kp === 415 || kp === 19 || kp === 179) {
                var vpp = document.getElementById("video");
                if (vpp) {
                    if (vpp.paused) { try { vpp.play(); } catch (e1) {} }
                    else { try { vpp.pause(); } catch (e2) {} }
                }
                showOsd();
                e.preventDefault();
                return;
            }
            if (kp !== 37 && kp !== 39) return;
            var vp = document.getElementById("video");
            var cbp = state.currentPlayback;
            if (!cbp || cbp.kind !== "vod" || !vp || !isFinite(vp.duration) || vp.duration <= 0) return;
            var springP = (kp === 39 ? 10 : -10);
            try {
                vp.currentTime = Math.max(0, Math.min(vp.duration - 1, vp.currentTime + springP));
            } catch (er) { return; }
            var sk = document.getElementById("osd-skip");
            if (sk) {
                sk.textContent = (kp === 39 ? "▶▶ +10 s" : "◀◀ −10 s");
                sk.classList.remove("hidden");
                clearTimeout(state.skipTimer);
                state.skipTimer = setTimeout(function () { sk.classList.add("hidden"); }, 1200);
            }
            showOsd();
            e.preventDefault();
            return;
        }
        /* In einem Eingabefeld gehoeren die Pfeiltasten dem Text bzw. der
           Bildschirmtastatur, nicht der Navigation. */
        var ae = document.activeElement;
        if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA")) return;
        var k = e.keyCode;
        if (k === 38) { if (navVertikal(-1)) e.preventDefault(); }
        else if (k === 40) { if (navVertikal(1)) e.preventDefault(); }
        else if (k === 37) { if (navHorizontal(-1)) e.preventDefault(); }
        else if (k === 39) { if (navHorizontal(1)) e.preventDefault(); }
    }, true);

    /* =================================================================
     *  1.5.1 FLUCHT AUS EINGABEFELDERN
     *  In einem Input frassen Pfeiltasten nur den Cursor, und Back tat
     *  nichts - Smarty sass im Suchfeld fest. Jetzt gilt in JEDEM Feld
     *  (Suche, Umbenennen, PIN in den Einstellungen; NICHT PIN-Gate):
     *  Back/Taste = Feld verlassen + aktiven Tab fokussieren,
     *  Hoch/Runter = Feld verlassen + in die Tab-Zeile bzw. Liste.
     *  Links/Rechts bleibt beim Text-Cursor.
     * ================================================================= */
    document.addEventListener("keydown", function (e) {
        var ae = document.activeElement;
        if (!ae || (ae.tagName !== "INPUT" && ae.tagName !== "TEXTAREA")) return;
        if (state.currentView === "view-unlock") return;   /* PIN-Gate: Feld behaelt Fokus */
        var k = e.keyCode;
        var isBack = k === 10009 || k === 461 || k === 27;
        /* 1.5.5: RECHTS im Suchfeld geht raus zu den Einstellungs-
           Buttons (Downloads | Einstellungen | Suchfeld Ring der
           Topbar-Zeile). Links/Up/Back/Down wie bisher raus. */
        if (k === 39 && ae.classList && ae.classList.contains("search")) {
            e.preventDefault();
            e.stopPropagation();
            ae.blur();
            var tbr = fokusListe("topbar");
            if (tbr.length) fokusSetzen(tbr[0]);
            return;
        }
        if (k !== 38 && k !== 40 && !isBack) return;
        e.preventDefault();
        e.stopPropagation();
        ae.blur();
        if (state.currentView === "view-groups") { fokusSetzen(document.querySelector("#grp-list .grp-row")); return; }
        if (state.currentView === "view-settings") {
            var sv = fokusListe("settings");
            if (sv.length) fokusSetzen(sv[0]);
            return;
        }
        if (isBack || k === 38) {
            var t = document.querySelector(".tabs .tab.active") || document.querySelector(".tabs .tab");
            fokusSetzen(t);
        } else {
            var ziel = (state.tab === "live" || !state.tab) ? "chans" : "grid";
            var l = fokusListe(ziel);
            if (l.length) fokusSetzen(l[0]);
        }
    }, true);

    /* 1.5.201: OK auf der Suchzeile legt den Fokus ins Feld - erst damit
       oeffnet das Geraet die Bildschirmtastatur. */
    document.addEventListener("keydown", function (e) {
        if (e.keyCode !== 13 && e.keyCode !== 29443) return;
        var el = document.activeElement;
        if (!el || !el.classList || !el.classList.contains("search-row")) return;
        var feld = null;
        try { feld = el.querySelector("input, textarea"); } catch (errF) {}
        if (!feld) return;
        e.preventDefault();
        e.stopPropagation();
        try { feld.focus(); } catch (errG) {}
    }, true);

    /* Menue-Buttons: Enter explizit behandeln und die Propagierung
       stoppen. Auf einem <button> feuert Enter nativ ein click(), aber
       weitere keydown-Handler (Player-OSD, Menue-Taste) liefen ebenfalls
       und setzten menuState zurueck - danach war menuState.cat null und
       "Nach unten" tat nichts mehr. */
    document.addEventListener("keydown", function (e) {
        if (e.keyCode !== 13 && e.keyCode !== 29443) return;
        var el = document.activeElement;
        if (!el || !el.classList || !el.classList.contains("menu-btn")) return;
        if (el.disabled) { e.preventDefault(); e.stopPropagation(); return; }
        e.preventDefault();
        e.stopPropagation();
        el.click();
    }, true);

    /* Enter/OK auf einem fokussierten <div>: der Browser klickt nur
       echte Buttons und Links. Kategorien und Sender sind divs, also
       muss der Klick hier ausgeloest werden.
       1.5.1 LANGE DRUCK: OK HALTEN (key-repeat) auf einer GRUPPE oeffnet
       das Untermenue (Desktop-Praezedenz: kurzer Druck = anwaehlen,
       langer Druck = verwalten/ausblenden). Nur das ERSTE keydown
       aktivieren, repeats fuehren ins Menue statt Klick-Reihen. */
    document.addEventListener("keydown", function (e) {
        if (e.keyCode !== 13 && e.keyCode !== 29443) return;
        var el = document.activeElement;
        if (!el) return;
        /* innerhalb des Gruppen-Menues gilt OK direkt (markieren, Buttons);
           das Halten-Menue nur in den SEITEN-Kategorien. Original-FBs
           senden kein repeat: dort bleibt OK = waehlen, das Menue kommt
           aus Einstellungen bzw. Zeiger-Langpress. */
        if (el.closest && el.closest("#menu-body")) { el.click(); return; }
        if (el.classList.contains("cat")) {
            if (e.repeat) { katMenueVonEl(el); return; }
            e.preventDefault();
            e.stopPropagation();
            el.click();
            return;
        }
        if (el.classList.contains("ch") || el.classList.contains("grid-item")) {
            e.preventDefault();
            el.click();
        }
    });
    /* Pointer-Variante: Zeiger 550 ms auf einer Gruppe halten = Menue;
       der dann folgende Klick wird unterdrueckt (__lpFlag). */
    document.addEventListener("pointerdown", function (ev) {
        if (state.currentView !== "view-home") return;
        var c = ev.target && ev.target.closest ? ev.target.closest(".cat") : null;
        if (!c) return;
        window.__lpKat = c;
        window.__lpTimer = setTimeout(function () {
            window.__lpFlag = true;
            katMenueVonEl(window.__lpKat);
            setTimeout(function () { window.__lpFlag = false; }, 400);
        }, 550);
    }, true);
    function lpAbbrechen() {
        clearTimeout(window.__lpTimer);
        /* Nach einem Longpress den folgenden Klick abfangen: das Flag
           bleibt bis kurz nach dem pointerup-Click stehen. */
        if (window.__lpFlag) {
            setTimeout(function () { window.__lpFlag = false; }, 350);
        }
    }
    document.addEventListener("pointerup", lpAbbrechen, true);
    document.addEventListener("pointercancel", lpAbbrechen, true);
    document.addEventListener("pointermove", function (ev) {
        if (ev.movementX || ev.movementY) lpAbbrechen();
    }, true);

    /* Gruppen-Untermenue von einem Kategorie-Element aus oeffnen
       (live: data-cat-id in #live-categories; filme/serien: data-mcat-id /
       data-scat-id in der Sidebar). */
    window.katMenueVonEl = function (el) {
        if (!el || !el.getAttribute) return;
        var catId = el.getAttribute("data-cat-id") || el.getAttribute("data-mcat-id") || el.getAttribute("data-scat-id");
        if (!catId) return;
        var scope = el.closest("#live-categories") ? "live" :
            el.getAttribute("data-mcat-id") ? "movies" : "series";
        var cats = scope === "live" ? state.categories :
            scope === "movies" ? state.vodCategories : state.seriesCategories;
        for (var i = 0; i < cats.length; i++) {
            if (String(cats[i].category_id) === String(catId)) { openCatMenu(scope, cats[i], 0); return; }
        }
    };

    // OK-Taste im Player = OSD togglen
    document.addEventListener("keydown", function (e) {
        /* Enter auf einer fokussierten EPG-Sendung startet den Sender.
           tabIndex allein reicht nicht: ein <div> loest bei Enter keinen
           Klick aus. */
        if (e.keyCode === 13 || e.keyCode === 29443) {
            var ael = document.activeElement;
            if (ael && ael.classList && ael.classList.contains("epg-prog")) {
                e.preventDefault();
                e.stopPropagation();
                ael.click();
                return;
            }
        }
        if (state.currentView === "view-player" && (e.keyCode === 13 || e.keyCode === 29443)) {
            var osd = document.getElementById("osd");
            if (osd.classList.contains("hidden")) showOsd(5000); else osdZu();
        }
    });

    /* startFlow() läuft oben über ensureIdentity().then(startFlow) */
}

function stopPlayback() {
    stopWatchdog();
    stopVodWatch();
    osdZu();
    state.queue = [];
    state.queueIdx = -1;
    state.creditsShown = false;
    var hint = document.getElementById("credits-hint");
    if (hint) hint.classList.add("hidden");
    if (state.hls) { try { state.hls.destroy(); } catch (e) {} state.hls = null; }
    var video = document.getElementById("video");
    /* 1.5.214: Handler zuerst abmelden, dann Medien abbauen - und jeden
       Schritt einzeln absichern. Wirft die Tizen-Pipeline (bei kaputten
       Streams ueblich), blieben sonst currentPlayback und die Anbieter-
       Sperre gesetzt und der naechste Start verhielt sich falsch. */
    vidListenerRaum();
    try { video.pause(); } catch (e1) {}
    try { video.removeAttribute("src"); } catch (e2) {}
    try { video.load(); } catch (e3) {}
    try { video.playbackRate = 1; } catch (e4) {}
    if (state.skipTimer) { clearTimeout(state.skipTimer); state.skipTimer = null; }
    /* 1.5.214: Vorschau-Prefetch beenden - er hielt sonst bis zu 20-40 s
       eine zweite Verbindung zum Anbieter offen. */
    try { zapPrefetchAbort(); } catch (e5) {}
    var vp0 = document.getElementById("view-player");
    if (vp0) vp0.classList.remove("ui-visible");
    state.currentPlayback = null;
    /* Nachgeholtes EPG: jetzt ist der Anschluss wieder frei. */
    if (anbieterSperre.epgOffen) {
        anbieterSperre.epgOffen = false;
        if (state.epgNachholTimer) { clearTimeout(state.epgNachholTimer); state.epgNachholTimer = null; }
        state.epgNachholTimer = setTimeout(function () {
            state.epgNachholTimer = null;
            /* 1.5.214: Wenn inzwischen wieder etwas laeuft, nicht nachladen. */
            if (state.currentPlayback) { anbieterSperre.epgOffen = true; return; }
            try {
                loadXmltv().then(function () {
                    if (state.tab === "epg") renderEpg();
                    if (state.currentView === "view-home" && (!state.tab || state.tab === "live")) renderLiveChannels();
                }).catch(function () {});
            } catch (e) { }
        }, 1200);
    }
}

document.addEventListener("DOMContentLoaded", function () { try { appVersionLaden(); } catch (e) {} });
document.addEventListener("DOMContentLoaded", init);

/* =====================================================================
 * Einstellungen als Kacheln (v1.5.182)
 * Die vorhandenen Zeilen bleiben woertlich im Text und werden nur per DOM
 * in vier Kategorie-Seiten verschoben -> alle IDs/Handler bleiben gueltig.
 * ===================================================================== */
(function () {
    var GRUPPEN = [
        { ziel: "view-set-display", titel: "Bild & Bedienung",
          sub: "Schriftgrösse · Vorschau · Programmnummern · Sprache" },
        { ziel: "view-set-content", titel: "Verbindung & Inhalte",
          sub: "Jellyfin · Leitungsserver · Zusatzinfos" },
        { ziel: "view-cameras", titel: "Kameras & Streams",
          sub: "Kameras · freie Streams · Kamera-Server" },
        { ziel: "view-set-system", titel: "Sicherheit & System",
          sub: "Kindersicherung · Schoner · Leitung · Über" }
    ];

    function zielBody(vid) {
        var v = document.getElementById(vid);
        return v ? v.querySelector(".settings-body") : null;
    }

    function bauen() {
        var src = document.getElementById("view-settings");
        if (!src) return;
        var body = src.querySelector(".settings-body");
        if (!body || body.getAttribute("data-kacheln") === "1") return;

        var bD = zielBody("view-set-display"),
            bC = zielBody("view-set-content"),
            bM = zielBody("view-set-cams"),
            bS = zielBody("view-set-system");
        if (!bD || !bC || !bM || !bS) return;

        var ziel = bD;
        var kinder = Array.prototype.slice.call(body.children);

        for (var i = 0; i < kinder.length; i++) {
            var el = kinder[i];
            var cls = el.className || "";

            if (cls.indexOf("settings-group") >= 0 || cls.indexOf("settings-sec") >= 0) {
                var t = (el.textContent || "").toLowerCase();
                if (t.indexOf("verbindung") >= 0) ziel = bC;
                else if (t.indexOf("kamera") >= 0) ziel = bM;
                else if (t.indexOf("sicherheit") >= 0) ziel = bS;
                else ziel = bD;            /* "Bild & Bedienung" und alles davor */
                continue;                  /* Ueberschrift entfaellt - die Seite hat einen Titel */
            }

            /* Ausnahme: die Zusatzinfos gehoeren zu den Inhalten, nicht zum System */
            var first = el.querySelector ? el.querySelector("span") : null;
            var label = first ? (first.textContent || "").toLowerCase() : "";
            /* Sonderfall darf den Gruppen-Zeiger NICHT dauerhaft umbiegen */
            var zielEl = (label.indexOf("imdb") >= 0) ? bC : ziel;

            zielEl.appendChild(el);
        }

        /* ---- Kacheln auf der Startseite ---- */
        body.innerHTML = "";
        body.setAttribute("data-kacheln", "1");

        var wrap = document.createElement("div");
        wrap.className = "set-tiles";

        for (var g = 0; g < GRUPPEN.length; g++) {
            var gr = GRUPPEN[g];
            var kachel = document.createElement("div");
            kachel.className = "settings-row set-tile";
            kachel.setAttribute("tabindex", "0");

            var txt = document.createElement("div");
            txt.className = "set-txt";

            var tit = document.createElement("span");
            tit.className = "set-title";
            tit.textContent = gr.titel;

            var sub = document.createElement("span");
            sub.className = "set-sub";
            sub.textContent = gr.sub;

            txt.appendChild(tit);
            txt.appendChild(sub);

            var btn = document.createElement("button");
            btn.className = "btn-ghost";
            btn.textContent = "Öffnen →";

            (function (vid) {
                btn.onclick = function () { show(vid); };
            })(gr.ziel);

            kachel.appendChild(txt);
            kachel.appendChild(btn);
            wrap.appendChild(kachel);
        }
        body.appendChild(wrap);

        /* ---- Zurueck-Knoepfe der Kategorieseiten ---- */
        for (var k = 0; k < GRUPPEN.length; k++) {
            var bk = document.getElementById("btn-" + GRUPPEN[k].ziel + "-back");
            if (bk) bk.onclick = function () { show("view-settings"); };
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", bauen);
    } else {
        bauen();
    }
    window.__settingsKacheln = bauen;
})();
