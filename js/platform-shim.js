/* ============================================================
   Tizen-Plattform-Shim fuer die webOS-App (Smartys Player)
   Bildet webOS/PalmSystem-Aufrufe auf Tizen ab und uebersetzt
   Tizen-Tastencodes in webOS-Codes (10009 -> 461 usw.).
   ============================================================ */
(function () {
    'use strict';
    var noop = function () {};

    if (!window.webOS) { window.webOS = {}; }
    if (!window.webOS.service) { window.webOS.service = {}; }
    if (typeof window.webOS.service.request !== 'function') {
        window.webOS.service.request = function (uri, params) {
            var sub = null;
            try {
                if (params && typeof params.subscribe === 'boolean' && params.subscribe && typeof params.onSuccess === 'function') {
                    sub = true;
                }
                if (params && typeof params.onFailure === 'function') {
                    setTimeout(function () {
                        try { params.onFailure({ errorCode: -1, errorText: 'Tizen: Dienst nicht verfuegbar' }); } catch (e1) {}
                    }, 1);
                }
            } catch (e2) {}
            return { cancel: noop };
        };
    }
    if (typeof window.webOS.deviceInfo !== 'object') { window.webOS.deviceInfo = {}; }

    /* PalmSystem: DUID aus Tizen-Geraete-API */
    if (!window.PalmSystem) {
        var duid = '';
        try {
            if (window.webapis && webapis.productinfo && webapis.productinfo.getDuid) {
                duid = webapis.productinfo.getDuid() || '';
            }
        } catch (eD) {}
        window.PalmSystem = {
            deviceUID: duid,
            deviceInfo: duid,
            identifier: duid,
            platformBack: noop,
            keepAlive: noop,
            setWindowOrientation: noop,
            deviceType: 'tv'
        };
    }
    if (!window.webOSSystem) {
        window.webOSSystem = { platformBack: noop, close: noop, setWindowOrientation: noop };
    }

    /* Tizen-Tastencodes -> webOS-Codes */
    var KEYMAP = {
        10009: 461,   /* RETURN -> Back */
        10182: 461,   /* EXIT -> Back */
        10252: 415,   /* PLAY  */
        10253: 19,    /* PAUSE */
        427: 33,      /* CHANNEL UP -> PageUp */
        428: 34,      /* CHANNEL DOWN -> PageDown */
        10221: 33,
        10222: 34
    };
    window.addEventListener('keydown', function (ev) {
        var t = KEYMAP[ev.keyCode];
        if (t && t !== ev.keyCode) {
            try {
                Object.defineProperty(ev, 'keyCode', { get: function () { return t; }, configurable: true });
                Object.defineProperty(ev, 'which', { get: function () { return t; }, configurable: true });
            } catch (eK) {}
        }
    }, true);
})();




/* ============================================================
   TIZEN-NAVIGATION (App-weit, eine einzige)
   Die webOS-App navigiert ueber document.activeElement plus
   eigene Spalten-Handler. Auf Tizen funktioniert das nur in
   Ansichten, die selbst einen Fokus setzen. Hier liegt daher
   EINE globale Navigation fuer die ganze App:
     - laeuft in der Capture-Phase, VOR allen webOS-Handlern
     - Pfeile laufen linear durch alle sichtbaren Bedienelemente
     - in Textfeldern: Runter/Rechts verlaesst das Feld,
       Links/Rechts bleibt beim Textcursor
     - Ausnahmen: Player (Spulen) und Kamera-Wand (Geometrie)
       behalten ihre eigenen Pfeil-Funktionen
     - OK/Enter wird NICHT abgefangen (Buttons klicken nativ,
       die App behandelt .cat/.ch/.grid-item selbst)
   ============================================================ */
(function () {
    'use strict';
    
/* ---- Telemetrie (v1.5.140, oeffentlich ab 1.5.210): schickt kurze
   Meldungen an player.smartys.tech/probe, damit Fehler am Geraet auch
   auswaerts messbar sind (vorher Thinky-LAN-IP = nur im eigenen Netz).
   Image-Objekt = kein CORS; der Endpunkt antwortet 204, jeder Query
   steht im nginx-Access-Log. */
var TEL_URL = 'https://player.smartys.tech/probe?app=tel&m=';
var _telQ = [];
function kurz(el) {
    if (!el) return 'null';
    var n = el.id ? '#' + el.id : (el.className ? '.' + String(el.className).split(' ')[0] : el.tagName);
    return n;
}
function tel() {
    if (!_telQ.length) return;
    var m = _telQ.join(' | '); _telQ = [];
    try { new Image().src = TEL_URL + encodeURIComponent(m.slice(0, 380)) + '&t=' + Date.now(); } catch (e) {}
}
function tel1(m) {
    _telQ.push(m);
    if (_telQ.length >= 10) { tel(); return; }
    /* 1.5.214: EIN laufender Sammeltimer statt einem pro Aufruf. Bei
       Tastenwiederholung entstanden vorher Dutzende Timer, von denen alle
       bis auf den ersten sofort zurueckkehrten. */
    if (_telTimer) return;
    _telTimer = setTimeout(function () { _telTimer = null; tel(); }, 400);
}
var _telTimer = null;
/* 1.5.213: Kritische Player-Ereignisse (VOD-*) koennen nicht 400 ms warten -
   bei einem nativen Crash ist der Prozess vorher weg und die Meldung
   verloren. telNow sendet sofort und unabhaengig von der Batch-Queue. */
function telNow(m) { try { new Image().src = TEL_URL + encodeURIComponent(String(m).slice(0, 380)) + '&t=' + Date.now(); } catch (e) {} }

/* 1.5.215: DIESE DATEI IST EIN IIFE. tel/tel1/telNow waren damit nur im
   Shim sichtbar - jeder Aufruf aus app.js lief in ein stilles
   "typeof tel1 === 'function'" = false bzw. in ein leeres catch{}.
   Deshalb kamen monatelang nur Shim-Meldungen (key, BOOT, SEL) im Log an,
   aber NIE SHOW, VOD-OK, VOD-HEIL, RESUME-*, LIVE-AUS - und die
   Fehlersuche am TV war blind. Jetzt ausdruecklich global. */
window.tel = tel;
window.tel1 = tel1;
window.telNow = telNow;
window.telURL = TEL_URL;

var SEL = '[tabindex="0"], button, input, select, textarea, a[href], ' +
              '.cat, .ch, .grp-row, .grp-btn, .menu-item, .tab, .settings-row, ' +
              '.grid-item, .epg-prog, .menu-btn, .search-row, [role="button"]';

    function sichtbar(e) {
        if (!e || e.disabled || e.type === 'hidden') return false;
        if (e.getAttribute && e.getAttribute('tabindex') === '-1') return false;
        if (!e.offsetWidth || !e.offsetHeight) return false;
        var cs = window.getComputedStyle ? getComputedStyle(e) : null;
        if (cs && (cs.visibility === 'hidden' || cs.display === 'none')) return false;
        return true;
    }

    /* 1.5.214: Kandidatenliste merken.
       Vorher lief bei JEDER Pfeiltaste ein querySelectorAll ueber 18 Selektoren
       und danach pro Treffer getComputedStyle() plus offsetWidth/offsetHeight -
       jeder dieser Zugriffe erzwingt einen Layout-Flush. Auf dem TV war das der
       teuerste Einzelposten der Bedienung ("Hacken beim Blaettern").
       Gueltig bleibt der Cache, solange Ansicht und Knotenzahl gleich sind -
       jede Listen-Renderung aendert die Knotenzahl. Findet navBy das aktuelle
       Element nicht in der Liste, wird einmal hart neu gesammelt. */
    var _selCache = { sig: '', list: null };

    function selSig() {
        var v = (window.state && window.state.currentView) ? window.state.currentView : '?';
        return v + '#' + document.getElementsByTagName('*').length;
    }

    function sammeln(neu) {
        var sig = selSig();
        if (!neu && _selCache.list && _selCache.sig === sig) return _selCache.list;
        var all = document.querySelectorAll(SEL), out = [];
        for (var i = 0; i < all.length; i++) {
            var el = all[i];
            /* FESTE REGEL: Eingabefelder werden von der Pfeil-Navigation
               uebersprungen - sonst springt auf Tizen sofort die
               Bildschirmtastatur auf. Die umgebende Zeile bekommt den Fokus,
               OK auf der Zeile oeffnet das Feld. */
            if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') continue;
            if (sichtbar(el)) {
                /* Ohne tabindex ignoriert der Browser el.focus() - der Fokus
                   faellt sofort auf BODY zurueck ("komme nicht auf die
                   Felder"). Deshalb hier nachruesten. */
                if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
                out.push(el);
            }
        }
        _selCache = { sig: selSig(), list: out };
        if (window.__tizenDebug) tel1('SEL=' + out.length);
        return out;
    }

    /* Zeilen/Boxen mit Eingabefeld fokussierbar machen - ohne das waeren
       die Felder nicht erreichbar, weil sie selbst uebersprungen werden. */
    function zeilenAktivieren() {
        var rows = document.querySelectorAll('.settings-row, #jf-form > div, .unlock-box, #pin-form > div, .search-row');
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            if (!r.querySelector) continue;
            if (r.querySelector('input, textarea') && !r.hasAttribute('tabindex')) {
                r.setAttribute('tabindex', '0');
            }
        }
        /* Die Liste hat sich geaendert - naechste Taste sammelt neu. */
        _selCache = { sig: '', list: null };
    }

    var lastNav = null;

    function fokussiere(el) {
        if (!el) return false;
        lastNav = el;
        try {
            if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
            el.focus();
            if (document.activeElement !== el) {
                setTimeout(function () { try { el.focus(); } catch (e2) {} }, 40);
            }
        } catch (eF) {}
        if (window.__tizenDebug) tel1('F:' + kurz(el) + ' aktiv=' + kurz(document.activeElement));
        try {
            el.focus();
            if (el.scrollIntoView) { try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (eSc) { el.scrollIntoView(false); } }
        } catch (e) { return false; }
        return true;
    }

    /* Richtungsabhaengig (geometrisch) statt linear: das Element wird in
       der gedrueckten Richtung gesucht (Abstand in Richtung + 2x Quer-
       abstand). Das entspricht dem Verhalten am LG. */
    var DIRS = { 40: [0, 1], 38: [0, -1], 39: [1, 0], 37: [-1, 0] };

    function navBy(dirKey, vonEl) {
        var els = sammeln();
        if (window.__tizenDebug) tel1('nav ' + dirKey + ' els=' + els.length + ' from=' + kurz(vonEl || document.activeElement));
        if (!els.length) return false;
        var cur = vonEl || document.activeElement;
        if (cur && cur.classList && cur.classList.contains('settings-row')) {
            var child = cur.querySelector('button, input, textarea, [tabindex="0"]');
            if (child) cur = child;
        }
        /* 1.5.214: Cache kann nach einem Re-render mit gleicher Knotenzahl
           veraltet sein. Dann einmal hart neu sammeln, bevor die
           geometrische Suche auf tote Knoten laeuft. */
        if (cur && els.indexOf(cur) === -1 && document.body.contains(cur)) {
            els = sammeln(true);
        }
        if (!cur || els.indexOf(cur) === -1) {
            /* FESTE REGEL: NIEMALS auf das erste Element der Seite springen -
               das ist A- in der Topbar ("cursor springt nach ganz oben auf
               Schriftgroesse A-"). Stattdessen von der Position des aktuellen
               Elements aus das naechste in der gedrueckten Richtung suchen. */
                                                if (cur && cur.getBoundingClientRect) {
                var cr0 = cur.getBoundingClientRect();
                var d0 = DIRS[dirKey] || [0, 1];
                var c0x = cr0.left + cr0.width / 2, c0y = cr0.top + cr0.height / 2;
                var best0 = null, bs0 = Infinity;
                for (var j0 = 0; j0 < els.length; j0++) {
                    var r0 = els[j0].getBoundingClientRect();
                    var ex0 = r0.left + r0.width / 2, ey0 = r0.top + r0.height / 2;
                    var dx0 = ex0 - c0x, dy0 = ey0 - c0y;
                    var in0 = d0[0] !== 0 ? dx0 * d0[0] : dy0 * d0[1];
                    if (in0 < 4) continue;
                    var q0 = d0[0] !== 0 ? Math.abs(dy0) : Math.abs(dx0);
                    var sc0 = in0 + q0 * 2;
                    if (sc0 < bs0) { bs0 = sc0; best0 = els[j0]; }
                }
                if (best0) {
                    tel1('fallback ' + kurz(cur) + '->' + kurz(best0));
                    return fokussiere(best0);
                }
            }
            var curView = document.activeElement ? document.activeElement.closest('.view') : null;
            if (curView) {
                var first = curView.querySelector('button, .settings-row, [tabindex="0"]');
                if (first) {
                    tel1('fallback-view ' + kurz(first));
                    return fokussiere(first);
                }
            }
            tel1('fallback leer fuer ' + kurz(cur));
            return false;
        }
        var d = DIRS[dirKey] || [0, 1];
        var cr = cur.getBoundingClientRect();
        var cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
        var best = null, bestScore = Infinity;
        for (var iL = 0; iL < els.length; iL++) {
            var el = els[iL];
            if (el === cur) continue;
            var r = el.getBoundingClientRect();
            var ex = r.left + r.width / 2, ey = r.top + r.height / 2;
            var dx = ex - cx, dy = ey - cy;
            var inRichtung = d[0] !== 0 ? dx * d[0] : dy * d[1];
            if (inRichtung < 8) continue;                    /* falsche Richtung */
            var quer = d[0] !== 0 ? Math.abs(dy) : Math.abs(dx);
            /* FESTE REGEL: Elemente, die in der Querachse UEBERLAPPEN, haben
               Vorrang. Vorher wurde die Quer-Distanz doppelt gewichtet - dadurch
               verlor eine breite Zeile (Mittelpunkt weit links) gegen einen
               schmalen Knopf zwei Zeilen tiefer ("Kamera wird uebersprungen"). */
            var ueberlappt = d[0] !== 0
                ? (r.top < cr.bottom - 4 && r.bottom > cr.top + 4)
                : (r.left < cr.right - 4 && r.right > cr.left + 4);
            var score = ueberlappt ? inRichtung : (inRichtung + quer * 3);
            if (score < bestScore) { bestScore = score; best = el; }
        }
        if (!best) return false;
        return fokussiere(best);
    }

    /* Nach "Fertig" in der Tastatur landet der Fokus auf BODY - dann findet
       die Navigation nichts. Deshalb zurueck auf die Zeile des Feldes. */
    document.addEventListener('focusout', function (ev) {
        var t = ev.target;
        if (!t || (t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA')) return;
        var zeile = null;
        try { zeile = t.closest ? t.closest('.settings-row, .unlock-box, .jf-buttons, .search-row') : null; } catch (eFO) {}
        setTimeout(function () {
            if (document.activeElement === document.body && zeile) fokussiere(zeile);
        }, 60);
    }, true);

    document.addEventListener('keydown', function (ev) {
        var k = ev.keyCode;
        /* WICHTIG: activeElement hier holen. Vorher stand die Zuweisung erst
           NACH dem OK-Block - durch var-Hoisting war ae0 dort undefined und
           OK auf einer Zeile tat nichts ("kann nicht in die Felder klicken"). */
        var ae0 = document.activeElement;
        var isArrow = (k === 37 || k === 38 || k === 39 || k === 40);
        var isBack = (k === 461 || k === 10009 || k === 27);
        tel1('key ' + k + ' @' + kurz(ae0));
        if (!isArrow && !isBack) {
            if (k === 13 && ae0) {
                /* Feld ist offen (Tastatur sichtbar): Fokus erneuern. */
                if (ae0.tagName === 'INPUT' || ae0.tagName === 'TEXTAREA') {
                    try { ae0.blur(); ae0.focus(); ev.preventDefault(); ev.stopImmediatePropagation(); } catch (eOk1) {}
                    return;
                }
                /* OK auf einer Zeile/Box mit Feld: Feld oeffnen (Tastatur). */
                var zielFeld = null;
                try { zielFeld = ae0.querySelector ? ae0.querySelector('input, textarea') : null; } catch (eOk2) {}
                if (zielFeld) {
                    ev.preventDefault();
                    ev.stopImmediatePropagation();
                    try { zielFeld.focus(); } catch (eOk3) {}
                    return;
                }
                /* OK auf einer Zeile ohne Feld: den Knopf darin druecken.
                   Sonst passiert bei "Oeffnen ->", "Umschalten", "Suchen"
                   nichts, weil der Fokus auf der Zeile liegt, nicht am Knopf. */
                var zielBtn = null;
                try { zielBtn = ae0.querySelector ? ae0.querySelector('button, [role="button"], a[href]') : null; } catch (eOk4) {}
                if (zielBtn) {
                    ev.preventDefault();
                    ev.stopImmediatePropagation();
                    tel1('OK->' + kurz(zielBtn));
                    try { zielBtn.click(); } catch (eOk5) {}
                    return;
                }
                /* OK direkt auf einem klickbaren Element (Kamera-Kachel = DIV mit
                   onclick, oder ein fokussierter Knopf): Enter loest bei DIVs
                   keinen click aus, deshalb selbst klicken. */
                var selbstKlickbar = false;
                try {
                    selbstKlickbar = !!(ae0 && typeof ae0.click === 'function' &&
                        (ae0.tagName === 'BUTTON' || ae0.getAttribute('role') === 'button' ||
                         ae0.onclick || (ae0.className && String(ae0.className).indexOf('cam-tile') >= 0)));
                } catch (eOk6) {}
                if (selbstKlickbar) {
                    ev.preventDefault();
                    ev.stopImmediatePropagation();
                    tel1('OK*' + kurz(ae0));
                    try { ae0.click(); } catch (eOk7) {}
                    return;
                }
            }
            return;
        }

        var st = window.state || {};
        /* Player und Kamera-Wand behalten ihre eigenen Pfeil-Funktionen */
        if (st.currentView === 'view-player' || st.camWall) return;

        /* ---- 1.5.201: Suchzeile als feste Stufe -----------------------
           Geometrisch liegt die Suchzeile weit rechts oben und wurde von
           der Pfeil-Navigation nie erreicht ("komme nicht auf die Suche").
           Deshalb hier fest verdrahtet, in beiden Richtungen:
             Tab-Zeile --runter--> Suche --runter--> Sender/Raster
             Sender/Raster --hoch--> Suche --hoch--> Tab-Zeile
           Das Feld selbst bleibt uebersprungen; OK auf der Zeile oeffnet
           es samt Tastatur (Block weiter unten). */
        var srow = document.querySelector(".pane:not(.hidden) .search-row");
        if (srow && sichtbar(srow)) {
            var aeS = document.activeElement;
            var inSuchFeld = aeS && (aeS.tagName === "INPUT" || aeS.tagName === "TEXTAREA") &&
                aeS.closest && aeS.closest(".search-row");
            var istTab = aeS && aeS.classList && aeS.classList.contains("tab");
            var zielTab = function () {
                return document.querySelector(".tabs .tab.active") || document.querySelector(".tabs .tab");
            };
            var zielListe = function () {
                var l = document.querySelector(".pane:not(.hidden) .ch");
                if (!l) l = document.querySelector(".pane:not(.hidden) .grid-item");
                return l;
            };
            var fest = false;
            if (k === 40 && istTab) { fokussiere(srow); fest = true; }
            else if (aeS === srow && k === 38) { var tA = zielTab(); if (tA) { fokussiere(tA); fest = true; } }
            else if (aeS === srow && k === 40) { var lA = zielListe(); if (lA) { fokussiere(lA); fest = true; } }
            else if (k === 38 && inSuchFeld) {
                try { aeS.blur(); } catch (eBf) {}
                var tB = zielTab(); if (tB) { fokussiere(tB); fest = true; }
            }
            else if (k === 38 && aeS && aeS.classList && aeS.classList.contains("cat")) {
                var catsS = Array.prototype.slice.call(document.querySelectorAll(".pane:not(.hidden) .sidebar .cat")).filter(sichtbar);
                if (catsS.length && catsS[0] === aeS) { fokussiere(srow); fest = true; }
            }
            if (fest) { ev.preventDefault(); ev.stopImmediatePropagation(); return; }
        }

        var ae = document.activeElement;
        var imFeld = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA');

        if (imFeld) {
            /* Runter / Rechts / Back: Feld verlassen und weiter navigieren.
               Links bleibt beim Textcursor. */
            if (k === 40 || k === 39 || isBack) {
                /* Weiter geht es von der ZEILE aus, in der das Feld liegt -
                   das Feld selbst ist kein Navigationsziel mehr. */
                var zeile = null;
                try { zeile = ae.closest ? ae.closest('.settings-row, #jf-form > div, .unlock-box, #pin-form > div, .search-row') : null; } catch (eC) {}
                if (!zeile) zeile = lastNav;
                try { ae.blur(); } catch (eB) {}
                ev.preventDefault();
                ev.stopImmediatePropagation();
                if (isBack) return;
                navBy(k, zeile);
                return;
            }
            return;
        }

        if (isBack) {
            /* Back gehoert der App: app.js hat eigene Handler (Overlays,
               Kamera-Wand, Profil -> Home, Unlock -> Pairing). Nur wenn
               keine Ansicht reagiert, Tizen-App beenden (wie am LG). */
            return;
        }
        ev.preventDefault();
        ev.stopImmediatePropagation();
        navBy(k);
    }, true);


/* Sichtbar-Schalter im Entschluesseln-Screen + Diagnosezeile */
window.addEventListener('load', function () {
    setTimeout(function () { tel1('BOOT el=' + document.querySelectorAll(SEL).length + ' rows=' + document.querySelectorAll('.settings-row').length + ' ti0=' + document.querySelectorAll('[tabindex="0"]').length); tel(); }, 1200);
    zeilenAktivieren();
    setTimeout(zeilenAktivieren, 500);
    document.addEventListener('click', function () {
        /* 1.5.214: entprellen - bei schnellem Klicken stapelten sich Timer
           und DOM-Scans (jeder Lauf: querySelectorAll ueber 5 Selektorlisten). */
        if (window.__zeilenTimer) clearTimeout(window.__zeilenTimer);
        window.__zeilenTimer = setTimeout(function () { window.__zeilenTimer = null; zeilenAktivieren(); }, 300);
    }, true);
    var eye = document.getElementById('btn-unlock-eye');
    if (eye) {
        eye.onclick = function () {
            var i = document.getElementById('unlock-input');
            if (!i) return;
            i.type = (i.type === 'password') ? 'text' : 'password';
            eye.textContent = (i.type === 'password') ? '\uD83D\uDC41 anzeigen' : '\uD83D\uDE48 verbergen';
            try { i.focus(); } catch (eE) {}
        };
    }
    /* Diagnosezeile NUR wenn ausdruecklich eingeschaltet
       (localStorage tizen_debug = "1"). Standard: aus - sie hing
       sonst sichtbar im Bild ("k:13 Body"). */
    if (localStorage.getItem('tizen_debug') === '1') {
        var dbg = document.createElement('div');
        dbg.id = 'tizen-dbg';
        dbg.style.cssText = 'position:fixed;left:10px;bottom:6px;font-size:15px;color:#6B7FA3;z-index:99999;pointer-events:none;font-family:Arial,sans-serif;';
        document.body.appendChild(dbg);
        document.addEventListener('keydown', function (ev) {
            setTimeout(function () {
                var ae = document.activeElement;
                var txt = 'k:' + ev.keyCode;
                if (ae) {
                    txt += ' | ' + ae.tagName;
                    if (ae.id) txt += '#' + ae.id;
                    if (ae.className && typeof ae.className === 'string') txt += '.' + ae.className.split(' ')[0];
                }
                dbg.textContent = txt;
            }, 30);
        }, true);
    }
});
})();


/* ============================================================
   Schriftgroesse global (Tizen) - Stufen per A+ / Einstellungen
   Wirkt ueber zoom auf body (skaliert auch Abstaende, wie am LG
   die "Schriftgroesse"-Einstellung). Wert bleibt gespeichert.
   ============================================================ */
(function () {
    var KEY = 'tizen_font_scale';
    var STUFEN = [1.0, 1.15, 1.3, 1.45, 1.6];
    var NAMEN = ['Normal', 'Groesser', 'Gross', 'Sehr gross', 'Riesig'];

    function stufe() {
        var v = parseFloat(localStorage.getItem(KEY));
        if (!v || STUFEN.indexOf(v) < 0) return 2;   /* Standard: Gross */
        return STUFEN.indexOf(v);
    }
    function anwenden() {
        var i = stufe();
        try {
            document.body.style.zoom = STUFEN[i];
        } catch (e) {
            document.documentElement.style.fontSize = (16 * STUFEN[i]) + 'px';
        }
        var s = document.getElementById('fontsize-status');
        if (s) s.textContent = NAMEN[i];
    }
    function weiter() {
        var i = (stufe() + 1) % STUFEN.length;
        try { localStorage.setItem(KEY, String(STUFEN[i])); } catch (e) {}
        anwenden();
    }
    function zurueck() {
        var i = (stufe() - 1 + STUFEN.length) % STUFEN.length;
        try { localStorage.setItem(KEY, String(STUFEN[i])); } catch (e) {}
        anwenden();
    }
    window.__tizenFontWeiter = weiter;
    window.__tizenFontAnwenden = anwenden;
    window.addEventListener('load', function () {
        anwenden();
        var b1 = document.getElementById('btn-fontsize');
        var b2 = document.getElementById('btn-fontsize-2');
        var m1 = document.getElementById('btn-fontminus');
        var m2 = document.getElementById('btn-fontminus-2');
        if (b1) b1.onclick = weiter;
        if (b2) b2.onclick = weiter;
        if (m1) m1.onclick = zurueck;
        if (m2) m2.onclick = zurueck;
        setTimeout(anwenden, 800);
    });
})();
