'use strict';

(function bootstrapContextMenu() {
  var FC = window.FC = window.FC || {};
  var utils = FC.utils;

  function ContextMenu() {
    this.element = utils.byId('context-menu');
    this.element.setAttribute('tabindex', '-1');
    this.panel = utils.byId('panel');
    this.lastOpener = null;
    this.onSelect = null;
    this.openFlag = false;
    this.items = [];
    this.focusedIndex = -1;
    this._outsideHandler = null;
    this._keyHandler = null;
    this.bind();
  }

  ContextMenu.prototype.bind = function bind() {
    var self = this;
    utils.on(this.element, 'click', function onMenuClick(event) {
      var item = utils.closestByClass(event.target, 'context-menu__item');
      var action;
      if (!item) {
        return;
      }
      action = item.getAttribute('data-action');
      if (!action) {
        return;
      }
      self.choose(action);
    });
    utils.on(this.element, 'keydown', function onMenuKeydown(event) {
      self.handleKeydown(event);
    });
  };

  ContextMenu.prototype.open = function open(items, x, y, opener, onSelect) {
    var self = this;
    var panelRect;
    var menuRect;
    var relativeX;
    var relativeY;
    var maxX;
    var maxY;
    if (this.openFlag) {
      this.close(false);
    }
    this.items = Array.isArray(items) ? items : [];
    this.onSelect = typeof onSelect === 'function' ? onSelect : null;
    this.lastOpener = opener || null;
    this.render();
    this.element.hidden = false;
    this.openFlag = true;
    this.focusedIndex = -1;
    panelRect = this.panel.getBoundingClientRect();
    menuRect = this.element.getBoundingClientRect();
    relativeX = x - panelRect.left;
    relativeY = y - panelRect.top;
    maxX = panelRect.width - menuRect.width - 9;
    maxY = panelRect.height - menuRect.height - 9;
    this.element.style.left = Math.round(utils.clamp(relativeX, 9, Math.max(9, maxX))) + 'px';
    this.element.style.top = Math.round(utils.clamp(relativeY, 9, Math.max(9, maxY))) + 'px';
    utils.focusWithoutScroll(this.element);
    this._outsideHandler = function outside(event) {
      if (!self.element.contains(event.target)) {
        self.close(false);
      }
    };
    this._keyHandler = function globalKeydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        self.close(true);
      }
    };
    setTimeout(function attachListeners() {
      document.addEventListener('mousedown', self._outsideHandler, true);
      document.addEventListener('keydown', self._keyHandler, true);
    }, 0);
  };

  ContextMenu.prototype.render = function render() {
    var self = this;
    utils.clear(this.element);
    this.items.forEach(function renderItem(item, index) {
      var element;
      if (item.separator) {
        element = utils.make('div', 'context-menu__separator');
        element.setAttribute('role', 'separator');
        self.element.appendChild(element);
        return;
      }
      element = utils.make('button', 'context-menu__item' + (item.danger ? ' context-menu__item--danger' : ''));
      element.type = 'button';
      element.setAttribute('role', 'menuitem');
      element.setAttribute('data-action', item.action);
      element.setAttribute('data-index', String(index));
      element.appendChild(utils.icon(item.icon || 'spark'));
      element.appendChild(utils.make('span', '', item.label));
      if (item.shortcut) {
        var shortcut = utils.make('kbd', '', item.shortcut);
        element.appendChild(shortcut);
      }
      self.element.appendChild(element);
    });
  };

  ContextMenu.prototype.choose = function choose(action) {
    var callback = this.onSelect;
    var opener = this.lastOpener;
    this.close(false);
    if (opener && opener.focus) {
      utils.focusWithoutScroll(opener);
    }
    if (callback) {
      callback(action);
    }
  };

  ContextMenu.prototype.close = function close(restoreFocus) {
    var opener = this.lastOpener;
    if (!this.openFlag) {
      return;
    }
    this.openFlag = false;
    this.element.hidden = true;
    utils.clear(this.element);
    if (this._outsideHandler) {
      document.removeEventListener('mousedown', this._outsideHandler, true);
      this._outsideHandler = null;
    }
    if (this._keyHandler) {
      document.removeEventListener('keydown', this._keyHandler, true);
      this._keyHandler = null;
    }
    this.onSelect = null;
    this.focusedIndex = -1;
    if (restoreFocus && opener && opener.focus) {
      utils.focusWithoutScroll(opener);
    }
    this.lastOpener = null;
  };

  ContextMenu.prototype.getFocusableItems = function getFocusableItems() {
    return Array.prototype.slice.call(this.element.querySelectorAll('.context-menu__item'));
  };

  ContextMenu.prototype.handleKeydown = function handleKeydown(event) {
    var items = this.getFocusableItems();
    var index;
    if (!items.length) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.focusedIndex = (this.focusedIndex + 1) % items.length;
      utils.focusWithoutScroll(items[this.focusedIndex]);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.focusedIndex = this.focusedIndex <= 0 ? items.length - 1 : this.focusedIndex - 1;
      utils.focusWithoutScroll(items[this.focusedIndex]);
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.focusedIndex = 0;
      utils.focusWithoutScroll(items[0]);
    } else if (event.key === 'End') {
      event.preventDefault();
      this.focusedIndex = items.length - 1;
      utils.focusWithoutScroll(items[items.length - 1]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.close(true);
    } else if (event.key === 'Tab') {
      this.close(true);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
    }
  };

  ContextMenu.prototype.isOpen = function isOpen() {
    return this.openFlag;
  };

  FC.ContextMenu = ContextMenu;
}());
