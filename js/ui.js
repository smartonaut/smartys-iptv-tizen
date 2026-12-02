"use strict";

/**
 * UI Engine for Smartys Player v2
 * Focuses on DOM recycling and efficient rendering.
 */
var UIEngine = (function() {

    // Helper to create elements quickly
    function createEl(tag, className, text) {
        var el = document.createElement(tag);
        if (className) el.className = className;
        if (text) el.textContent = text;
        return el;
    }

    // Focus handler optimized for webOS
    function setFocus(el) {
        if (!el) return;
        try {
            el.focus();
        } catch(e) {
            console.error("Focus failed", e);
        }
    }

    /**
     * VirtualList: Renders only visible items in a large list.
     * Uses a pool of elements to avoid DOM churn.
     */
    function VirtualList(container, options) {
        this.container = container;
        this.options = options; // { itemHeight: 74, renderItem: function(data, el) {} }
        this.data = [];
        this.pool = [];
        
        this.init();
    }

    VirtualList.prototype.init = function() {
        this.container.style.position = 'relative';
        this.container.style.overflowY = 'auto';
        
        this.content = createEl('div');
        this.container.appendChild(this.content);
        
        this.container.addEventListener('scroll', this.render.bind(this));
    };

    VirtualList.prototype.setData = function(newData) {
        this.data = newData;
        this.content.style.height = (this.data.length * this.options.itemHeight) + 'px';
        this.render();
    };

    VirtualList.prototype.render = function() {
        var scrollTop = this.container.scrollTop;
        var height = this.container.clientHeight || 800;
        
        var startIdx = Math.max(0, Math.floor(scrollTop / this.options.itemHeight) - 2);
        var endIdx = Math.min(this.data.length, startIdx + Math.ceil(height / this.options.itemHeight) + 5);
        
        var children = this.content.childNodes;
        for (var i = children.length - 1; i >= 0; i--) {
            var child = children[i];
            var idx = parseInt(child.getAttribute('data-idx'));
            if (isNaN(idx) || idx < startIdx || idx >= endIdx) {
                this.pool.push(child);
                this.content.removeChild(child);
            }
        }
        
        for (var j = startIdx; j < endIdx; j++) {
            var el = this.pool.length > 0 ? this.pool.pop() : createEl('div');
            el.setAttribute('data-idx', j);
            el.style.position = 'absolute';
            el.style.top = (j * this.options.itemHeight) + 'px';
            el.style.left = '0';
            el.style.right = '0';
            
            this.options.renderItem(this.data[j], el);
            this.content.appendChild(el);
        }
    };

    /**
     * VirtualGrid: Renders a grid of items (for VOD/Cams).
     * Recycles elements to maintain 60fps during navigation.
     */
    function VirtualGrid(container, options) {
        this.container = container;
        this.options = options; // { itemWidth: 160, itemHeight: 240, renderItem: function(data, el) {} }
        this.data = [];
        this.pool = [];
        
        this.init();
    }

    VirtualGrid.prototype.init = function() {
        this.container.style.position = 'relative';
        this.container.style.overflowY = 'auto';
        
        this.content = createEl('div');
        this.container.appendChild(this.content);
        
        this.container.addEventListener('scroll', this.render.bind(this));
    };

    VirtualGrid.prototype.setData = function(newData) {
        this.data = newData;
        var cols = Math.floor(this.container.clientWidth / this.options.itemWidth) || 4;
        var rows = Math.ceil(this.data.length / cols);
        this.content.style.height = (rows * this.options.itemHeight) + 'px';
        this.render();
    };

    VirtualGrid.prototype.render = function() {
        var scrollTop = this.container.scrollTop;
        var height = this.container.clientHeight || 800;
        var cols = Math.floor(this.container.clientWidth / this.options.itemWidth) || 4;
        
        var startRow = Math.max(0, Math.floor(scrollTop / this.options.itemHeight) - 1);
        var endRow = Math.min(Math.ceil(this.data.length / cols), startRow + Math.ceil(height / this.options.itemHeight) + 2);
        
        var children = this.content.childNodes;
        for (var i = children.length - 1; i >= 0; i--) {
            var child = children[i];
            var idx = parseInt(child.getAttribute('data-idx'));
            var row = Math.floor(idx / cols);
            if (isNaN(idx) || row < startRow || row >= endRow) {
                this.pool.push(child);
                this.content.removeChild(child);
            }
        }
        
        for (var j = startRow * cols; j < endRow * cols && j < this.data.length; j++) {
            var el = this.pool.length > 0 ? this.pool.pop() : createEl('div');
            el.setAttribute('data-idx', j);
            el.style.position = 'absolute';
            el.style.top = (Math.floor(j / cols) * this.options.itemHeight) + 'px';
            el.style.left = ((j % cols) * this.options.itemWidth) + 'px';
            el.style.width = this.options.itemWidth + 'px';
            el.style.height = this.options.itemHeight + 'px';
            
            this.options.renderItem(this.data[j], el);
            this.content.appendChild(el);
        }
    };

    return {
        createEl: createEl,
        setFocus: setFocus,
        VirtualList: VirtualList,
        VirtualGrid: VirtualGrid
    };
})();

var UI = UIEngine;
