"use strict";

/* ------------------------------------------------------------------ *
 *  Smartys IPTV — Tizen TV App
 *  Pairing-Modell identisch zur Android-/Desktop-App:
 *  Player-ID (MAC) + Pairing-Passwort -> panel.smartys.tech -> Playlist.
 * ------------------------------------------------------------------ */

var PANEL = "https://panel.smartys.tech";

var state = {
    playerId: null,
    pairingPw: null,
    token: null,
    providers: [],        // aktive Provider (Xtream-Credentials)
    categories: [],
    channels: [],
    selectedCat: null,
    currentChannel: null,
    hls: null,
};

/* ---------- Helpers: Player-ID + Pairing-Passwort (wie Android) ---------- */

function randomBytes(n) {
    var b = new Uint8Array(n);
    if (window.crypto && crypto.getRandomValues) {
        crypto.getRandomValues(b);
    } else {
        for (var i = 0; i < n; i++) b[i] = Math.floor(Math.random() * 256);
    }
    return b;
}

function genPlayerId() {
    var b = randomBytes(6);
    b[0] = (b[0] & 0xFE) | 0x02; // lokal-admin-Bit
    var parts = [];
    for (var i = 0; i < 6; i++) {
        parts.push(("0" + b[i].toString(16).toUpperCase()).slice(-2));
    }
    return parts.join(":");
}

function genPairingPw() {
    var CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    var b = randomBytes(12);
    var out = "";
    for (var i = 0; i < 12; i++) {
        out += CHARS[((b[i] % CHARS.length) + CHARS.length) % CHARS.length];
    }
    return out;
}

function ensureIdentity() {
    var id = localStorage.getItem("player_id");
    var pw = localStorage.getItem("pairing_pw");
    if (!id) { id = genPlayerId(); localStorage.setItem("player_id", id); }
    if (!pw) { pw = genPairingPw(); localStorage.setItem("pairing_pw", pw); }
    state.playerId = id;
    state.pairingPw = pw;
}

/* ---------- View-Wechsel ---------- */

function show(id) {
    var views = ["view-pairing", "view-loading", "view-channels", "view-player"];
    for (var i = 0; i < views.length; i++) {
        var el = document.getElementById(views[i]);
        if (views[i] === id) el.classList.remove("hidden");
        else el.classList.add("hidden");
    }
}

function setMsg(text, cls) {
    var el = document.getElementById("pair-msg");
    el.textContent = text;
    el.className = "msg" + (cls ? " " + cls : "");
}

/* ---------- Backend-API (panel.smartys.tech) ---------- */

function httpPostForm(url, params) {
    return new Promise(function (resolve, reject) {
        var xhr = new XMLHttpRequest();
        xhr.open("POST", url, true);
        xhr.setRequestHeader("Content-Type", "application/x-www-form-urlencoded");
        xhr.timeout = 10000;
        xhr.onload = function () { resolve(xhr); };
        xhr.onerror = function () { reject(new Error("Netzwerkfehler")); };
        xhr.ontimeout = function () { reject(new Error("Timeout")); };
        var body = Object.keys(params).map(function (k) {
            return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]);
        }).join("&");
        xhr.send(body);
    });
}

function httpGet(url, headers) {
    return new Promise(function (resolve, reject) {
        var xhr = new XMLHttpRequest();
        xhr.open("GET", url, true);
        xhr.timeout = 10000;
        if (headers) {
            for (var k in headers) xhr.setRequestHeader(k, headers[k]);
        }
        xhr.onload = function () { resolve(xhr); };
        xhr.onerror = function () { reject(new Error("Netzwerkfehler")); };
        xhr.ontimeout = function () { reject(new Error("Timeout")); };
        xhr.send();
    });
}

/* Pairing: MAC+PW -> Token */
function pair() {
    return httpPostForm(PANEL + "/api/v1/pair", {
        mac: state.playerId,
        password: state.pairingPw
    }).then(function (xhr) {
        if (xhr.status !== 200) throw new Error("Pairing fehlgeschlagen (HTTP " + xhr.status + ")");
        var body = JSON.parse(xhr.responseText);
        state.token = body.token;
        return state.token;
    });
}

/* Aktive Provider laden (Header Authorization: Bearer) */
function fetchProviders() {
    return httpGet(PANEL + "/api/v1/providers", {
        "Authorization": "Bearer " + state.token
    }).then(function (xhr) {
        if (xhr.status !== 200) throw new Error("Provider-Abruf fehlgeschlagen (HTTP " + xhr.status + ")");
        var body = JSON.parse(xhr.responseText);
        state.providers = (body.providers || []).filter(function (p) { return p.active; });
        if (state.providers.length === 0) throw new Error("EMPTY");
        return state.providers;
    });
}

/* Xtream: Kategorien + Streams des ersten Providers */
function xtreamGet(provider, action, extra) {
    var url = provider.server_url.replace(/\/+$/, "") + "/player_api.php?username=" +
        encodeURIComponent(provider.username) + "&password=" +
        encodeURIComponent(provider.password) + "&action=" + action;
    if (extra) {
        for (var k in extra) url += "&" + k + "=" + encodeURIComponent(extra[k]);
    }
    return httpGet(url).then(function (xhr) {
        if (xhr.status !== 200) throw new Error("Xtream-Fehler (HTTP " + xhr.status + ")");
        return JSON.parse(xhr.responseText);
    });
}

/* ---------- Flow ---------- */

function doPair() {
    setMsg("Verbinde mit panel.smartys.tech…");
    show("view-loading");
    pair()
        .then(fetchProviders)
        .then(function () {
            var p = state.providers[0];
            var catNames = {};
            return xtreamGet(p, "get_live_categories").then(function (cats) {
                state.categories = cats || [];
                cats.forEach(function (c) { catNames[c.category_id] = c.category_name; });
                return xtreamGet(p, "get_live_streams");
            }).then(function (streams) {
                var all = (streams || []).filter(function (s) { return s.name.indexOf("####") < 0; });
                all.forEach(function (s) { s.categoryName = catNames[s.category_id] || ""; });
                all.sort(function (a, b) { return (a.num || 0) - (b.num || 0); });
                state.channels = all;
                renderCategories();
                renderChannels();
                show("view-channels");
                setMsg("", "");
            });
        })
        .catch(function (e) {
            show("view-pairing");
            if (e.message === "EMPTY") {
                setMsg("Noch keine Playlist hinterlegt. Auf der Website einrichten, dann erneut prüfen.", "error");
            } else {
                setMsg("Keine Verbindung: " + e.message, "error");
            }
        });
}

/* ---------- Rendering ---------- */

function renderCategories() {
    var el = document.getElementById("categories");
    el.innerHTML = "";
    var all = document.createElement("div");
    all.className = "cat" + (state.selectedCat === null ? " active" : "");
    all.textContent = "Alle Kanäle";
    all.onclick = function () {
        state.selectedCat = null;
        renderCategories();
        renderChannels();
    };
    el.appendChild(all);

    state.categories.forEach(function (c) {
        var d = document.createElement("div");
        d.className = "cat" + (state.selectedCat === c.category_id ? " active" : "");
        d.textContent = c.category_name || c.name;
        d.onclick = function () {
            state.selectedCat = c.category_id;
            renderCategories();
            renderChannels();
        };
        el.appendChild(d);
    });
}

function renderChannels() {
    var el = document.getElementById("channels");
    el.innerHTML = "";
    var shown = state.channels;
    if (state.selectedCat !== null) {
        shown = shown.filter(function (c) { return c.category_id === state.selectedCat; });
    }
    shown.forEach(function (c) {
        var d = document.createElement("div");
        d.className = "ch";
        d.textContent = (c.num ? c.num + "  " : "") + c.name;
        d.onclick = function () { playChannel(c); };
        el.appendChild(d);
    });
}

/* ---------- Wiedergabe ---------- */

function streamUrl(ch) {
    var p = state.providers[0];
    var base = p.server_url.replace(/\/+$/, "");
    return base + "/live/" + encodeURIComponent(p.username) + "/" +
        encodeURIComponent(p.password) + "/" + ch.stream_id + ".m3u8";
}

function playChannel(ch) {
    state.currentChannel = ch;
    document.getElementById("player-title").textContent = ch.name;
    show("view-player");

    var video = document.getElementById("video");
    var url = streamUrl(ch);

    if (state.hls) { state.hls.destroy(); state.hls = null; }

    if (window.Hls && Hls.isSupported()) {
        var hls = new Hls({ liveSyncDurationCount: 3, enableWorker: true });
        state.hls = hls;
        hls.loadSource(url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, function () { video.play(); });
        hls.on(Hls.Events.ERROR, function (evt, data) {
            if (data.fatal) {
                hls.destroy();
                state.hls = null;
                show("view-channels");
            }
        });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        // Natives HLS (Safari-/WebKit-Engine)
        video.src = url;
        video.play();
    } else {
        show("view-channels");
        alert("Dieses Gerät unterstützt kein HLS.");
    }
}

/* ---------- Init ---------- */

function init() {
    ensureIdentity();
    document.getElementById("player-id").textContent = state.playerId;
    document.getElementById("pairing-pw").textContent = state.pairingPw;

    document.getElementById("btn-pair").onclick = doPair;

    document.getElementById("btn-back").onclick = function () {
        if (state.hls) { state.hls.destroy(); state.hls = null; }
        var video = document.getElementById("video");
        video.pause();
        video.removeAttribute("src");
        video.load();
        show("view-channels");
    };

    document.getElementById("btn-logout").onclick = function () {
        state.token = null;
        show("view-pairing");
    };

    // Tizen-Fernbedienung: Back-Taste beendet Player-Ansicht zuerst
    if (window.tizen && tizen.tvinputdevice) {
        var keyName = "MediaPlayPause";
        document.addEventListener("keydown", function (e) {
            var KEY_BACK = 10009;
            if (e.keyCode === KEY_BACK) {
                if (!document.getElementById("view-player").classList.contains("hidden")) {
                    document.getElementById("btn-back").onclick();
                    e.preventDefault();
                }
            }
        });
    }

    show("view-pairing");
}

document.addEventListener("DOMContentLoaded", init);
