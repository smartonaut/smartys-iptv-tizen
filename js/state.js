"use strict";

/**
 * State Manager for Smartys Player v2
 * Simple Observable Store to decouple Data from UI.
 */
var StateManager = (function() {
    var state = {};
    var listeners = {};

    return {
        set: function(key, value) {
            var oldValue = state[key];
            state[key] = value;
            
            if (oldValue !== value && listeners[key]) {
                listeners[key].forEach(function(cb) {
                    cb(value, oldValue);
                });
            }
        },

        get: function(key) {
            return state[key];
        },

        subscribe: function(key, callback) {
            if (!listeners[key]) listeners[key] = [];
            listeners[key].push(callback);
            // Initial call to sync UI
            if (state[key] !== undefined) {
                callback(state[key]);
            }
        },

        unsubscribe: function(key, callback) {
            if (!listeners[key]) return;
            listeners[key] = listeners[key].filter(function(cb) {
                return cb !== callback;
            });
        },

        // Utility for localStorage sync
        syncWithLocal: function(key, lsKey) {
            var val = localStorage.getItem(lsKey);
            if (val !== null) {
                try {
                    this.set(key, JSON.parse(val));
                } catch(e) {
                    this.set(key, val);
                }
            }
            // Auto-save whenever this key changes
            this.subscribe(key, function(newVal) {
                localStorage.setItem(lsKey, typeof newVal === 'object' ? JSON.stringify(newVal) : newVal);
            });
        }
    };
})();

// Initialize Global Store
var Store = StateManager;
