"use strict";

/**
 * Playback Module for Smartys Player v2
 * Handles HLS, Native Playback, Previews and Watchdog.
 */
var Playback = (function() {
    var videoEl = null;
    var pvVideoEl = null;
    var hls = null;
    var pvHls = null;
    var watchdogTimer = null;
    var lastPos = -1;
    var stillMs = 0;

    function setupVideo() {
        videoEl = document.getElementById('video');
        pvVideoEl = document.getElementById('pv-video');
    }

    function stop() {
        if (hls) {
            hls.destroy();
            hls = null;
        }
        if (watchdogTimer) {
            clearInterval(watchdogTimer);
            watchdogTimer = null;
        }
        if (videoEl) {
            videoEl.pause();
            videoEl.removeAttribute('src');
            try { videoEl.load(); } catch(e) {}
        }
        lastPos = -1;
        stillMs = 0;
    }

    function stopPreview() {
        if (pvHls) {
            pvHls.destroy();
            pvHls = null;
        }
        if (pvVideoEl) {
            pvVideoEl.pause();
            pvVideoEl.removeAttribute('src');
            pvVideoEl.muted = true;
            try { pvVideoEl.load(); } catch(e) {}
        }
    }

    function startWatchdog() {
        stopWatchdog();
        watchdogTimer = setInterval(function() {
            if (!videoEl || videoEl.paused || videoEl.ended) return;
            var pos = videoEl.currentTime;
            if (pos === lastPos && pos > 0) {
                stillMs += 1000;
                if (stillMs >= 3000) {
                    stillMs = 0;
                    reconnect();
                }
            } else {
                stillMs = 0;
                lastPos = pos;
            }
        }, 1000);
    }

    function stopWatchdog() {
        if (watchdogTimer) {
            clearInterval(watchdogTimer);
            watchdogTimer = null;
        }
    }

    function reconnect() {
        var current = Store.get('currentPlayback');
        if (!current) return;
        stop();
        play(current);
    }

    function play(playback) {
        stop();
        stopPreview();
        setupVideo();
        if (!videoEl) return;

        videoEl.src = playback.url;
        
        var isHls = /\.m3u8(\?|$)/.test(playback.url);
        if (isHls && window.Hls && Hls.isSupported()) {
            hls = new Hls({
                enableWorker: true,
                capLevelOnFPS: true
            });
            hls.loadSource(playback.url);
            hls.attachMedia(videoEl);
            hls.on(Hls.Events.MANIFEST_PARSED, function() {
                videoEl.play().catch(function() {});
            });
        } else {
            videoEl.play().catch(function() {});
        }

        if (playback.kind === 'live') {
            startWatchdog();
        }
    }

    function playPreview(playback) {
        stopPreview();
        setupVideo();
        if (!pvVideoEl) return;

        // Mute is mandatory for previews to avoid background noise
        pvVideoEl.muted = true;
        pvVideoEl.src = playback.url;
        
        var isHls = /\.m3u8(\?|$)/.test(playback.url);
        if (isHls && window.Hls && Hls.isSupported()) {
            pvHls = new Hls({
                enableWorker: true,
                capLevelOnFPS: true
            });
            pvHls.loadSource(playback.url);
            pvHls.attachMedia(pvVideoEl);
            pvHls.on(Hls.Events.MANIFEST_PARSED, function() {
                // SMART START: If it's a movie/vod, start at 10 mins (600s) instead of intro
                if (playback.kind === 'vod') {
                    pvVideoEl.currentTime = 600; 
                }
                pvVideoEl.play().catch(function() {});
            });
        } else {
            pvVideoEl.play().catch(function() {});
        }
    }

    return {
        play: play,
        stop: stop,
        stopPreview: stopPreview,
        playPreview: playPreview,
        setup: setupVideo
    };
})();

var PlaybackEngine = Playback;
