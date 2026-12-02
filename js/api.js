"use strict";

/**
 * API Module for Smartys Player v2
 * Centralized network communication.
 */
var Api = (function() {
    
    function request(method, url, opts) {
        return new Promise(function(resolve, reject) {
            var xhr = new XMLHttpRequest();
            xhr.open(method, url, true);
            
            var timeout = (opts && opts.timeout) || 15000;
            xhr.timeout = timeout;

            if (opts && opts.headers) {
                for (var k in opts.headers) xhr.setRequestHeader(k, opts.headers[k]);
            }

            xhr.onload = function() {
                if (xhr.status >= 200 && xhr.status < 300) {
                    try {
                        resolve(JSON.parse(xhr.responseText));
                    } catch(e) {
                        resolve(xhr.responseText);
                    }
                } else {
                    reject({ status: xhr.status, text: xhr.statusText, response: xhr.responseText });
                }
            };

            xhr.onerror = function() { reject(new Error("Network Error")); };
            xhr.ontimeout = function() { reject(new Error("Request Timeout")); };

            xhr.send(opts ? opts.body : undefined);
        });
    }

    function stripTrailingSlash(url) {
        return url.endsWith("/") ? url.slice(0, -1) : url;
    }

    return {
        call: request,

        panel: {
            pair: function(mac, pw) {
                return request("POST", "https://panel.smartys.tech/api/v1/pair", {
                    headers: { "Content-Type": "application/x-www-form-urlencoded" },
                    body: "mac=" + encodeURIComponent(mac) + "&password=" + encodeURIComponent(pw)
                });
            },
            getProviders: function(token) {
                return request("GET", "https://panel.smartys.tech/api/v1/providers", {
                    headers: { "Authorization": "Bearer " + token }
                });
            }
        },

        xtream: {
            getLiveCategories: function(server, user, pass) {
                var url = stripTrailingSlash(server) + "/player_api.php?username=" + encodeURIComponent(user) + "&password=" + encodeURIComponent(pass) + "&action=get_live_categories";
                return request("GET", url);
            },
            getLiveStreams: function(server, user, pass) {
                var url = stripTrailingSlash(server) + "/player_api.php?username=" + encodeURIComponent(user) + "&password=" + encodeURIComponent(pass) + "&action=get_live_streams";
                return request("GET", url);
            }
        },

        jellyfin: {
            authenticate: function(base, user, pw) {
                return request("POST", base + "/Users/AuthenticateByName", {
                    headers: { 
                        "Content-Type": "application/json",
                        "Authorization": "MediaBrowser Client=\"SmartysPlayer\", Device=\"webOS\", DeviceId=\"webos-1\", Version=\"1.5\""
                    },
                    body: JSON.stringify({ Username: user, Pw: pw })
                });
            },
            getItems: function(base, token, userId, type) {
                var fields = "Fields=ProductionYear,RunTimeTicks,Overview,CommunityRating,ImageTags,Genres,MediaSources,RecursiveItemCount,ChildCount";
                var url = base + "/Users/" + userId + "/Items?IncludeItemTypes=" + type + "&Recursive=true&SortBy=SortName&Limit=800&" + fields;
                return request("GET", url, {
                    headers: { "X-Emby-Token": token }
                });
            }
        }
        agent: {
            checkStorage: function() {
                return request("GET", "http://192.168.1.86:8099/storage/check");
            },
            download: function(url, filename) {
                return request("POST", "http://192.168.1.86:8099/storage/download", {
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url: url, filename: filename })
                });
            },
            listDownloads: function() {
                return request("GET", "http://192.168.1.86:8099/storage/list");
            },
            deleteDownload: function(filename) {
                return request("POST", "http://192.168.1.86:8099/storage/delete", {
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ filename: filename })
                });
            }
        },
    };
})();

var API = Api;
