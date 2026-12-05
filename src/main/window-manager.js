'use strict';

var path = require('path');
var electron = require('electron');
var BrowserWindow = electron.BrowserWindow;
var screen = electron.screen;
var constants = require('./constants');
var utils = require('./utils');

function WindowManager(options) {
  var opts = options || {};
  this.app = opts.app;
  this.settingsStore = opts.settingsStore;
  this.preloadPath = opts.preloadPath;
  this.rendererPath = opts.rendererPath;
  this.isDev = opts.isDev === true;
  this.win = null;
  this.mode = 'collapsed';
  this.collapsedBounds = null;
  this._collapseTimer = null;
}

WindowManager.prototype.computeCollapsedBounds = function computeCollapsedBounds(display) {
  var workArea = display.workArea;
  var width = constants.WINDOW.COLLAPSED_WIDTH;
  var height = constants.WINDOW.COLLAPSED_HEIGHT;
  var margin = constants.WINDOW.SCREEN_MARGIN;
  return {
    x: Math.round(workArea.x + workArea.width - width - margin),
    y: Math.round(workArea.y + workArea.height - height - margin),
    width: width,
    height: height
  };
};

WindowManager.prototype.create = function create() {
  var self = this;
  var display;
  var bounds;
  var settings = this.settingsStore.get();
  if (this.win) {
    return this.win;
  }
  display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  bounds = this.computeCollapsedBounds(display);
  this.collapsedBounds = bounds;

  this.win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: 104,
    minHeight: 104,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: true,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: settings.alwaysOnTop,
    title: 'FileCart',
    icon: path.join(__dirname, '..', '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: this.preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
      devTools: this.isDev
    }
  });

  if (!this.isDev) {
    this.win.setMenuBarVisibility(false);
  }
  this.win.setAlwaysOnTop(settings.alwaysOnTop, 'floating');

  this.win.webContents.setWindowOpenHandler(function denyWindow() {
    return { action: 'deny' };
  });

  this.win.webContents.on('will-navigate', function preventNavigation(event, url) {
    if (url !== self.win.webContents.getURL()) {
      event.preventDefault();
    }
  });

  this.win.webContents.on('will-attach-webview', function preventWebview(event) {
    event.preventDefault();
  });

  this.win.webContents.session.setPermissionRequestHandler(function denyPermission(webContents, permission, callback) {
    callback(false);
  });

  this.win.webContents.session.setPermissionCheckHandler(function denyPermissionCheck() {
    return false;
  });

  this.win.on('close', function onClose(event) {
    if (!self.app.isQuitting) {
      event.preventDefault();
      self.win.hide();
    }
  });

  this.win.on('ready-to-show', function onReady() {
    if (!self.win || self.win.isDestroyed()) {
      return;
    }
    self.win.showInactive();
  });

  this.win.on('closed', function onClosed() {
    self.win = null;
  });

  screen.on('display-metrics-changed', function onDisplayMetricsChanged() {
    self.repositionOnDisplayChange();
  });

  screen.on('display-removed', function onDisplayRemoved() {
    self.repositionOnDisplayChange();
  });

  this.win.loadFile(this.rendererPath);
  return this.win;
};

WindowManager.prototype.getWindow = function getWindow() {
  return this.win;
};

WindowManager.prototype.isAlive = function isAlive() {
  return !!this.win && !this.win.isDestroyed();
};

WindowManager.prototype.getMode = function getMode() {
  return this.mode;
};

WindowManager.prototype.getState = function getState() {
  var bounds = this.isAlive() ? this.win.getBounds() : this.collapsedBounds;
  return {
    mode: this.mode,
    visible: this.isAlive() ? this.win.isVisible() : false,
    bounds: bounds
  };
};

WindowManager.prototype.sendMode = function sendMode() {
  if (this.isAlive()) {
    this.win.webContents.send(constants.CHANNELS.WINDOW_MODE, this.mode);
  }
};

WindowManager.prototype.sendModeOnLoad = function sendModeOnLoad() {
  var self = this;
  if (!this.isAlive()) {
    return;
  }
  this.win.webContents.once('did-finish-load', function onLoaded() {
    self.sendMode();
  });
};

WindowManager.prototype.ensureExpandedBounds = function ensureExpandedBounds(current, display) {
  var workArea = display.workArea;
  var margin = 12;
  var width = Math.min(constants.WINDOW.EXPANDED_WIDTH, Math.max(420, workArea.width - margin * 2));
  var height = Math.min(constants.WINDOW.EXPANDED_HEIGHT, Math.max(420, workArea.height - margin * 2));
  var anchorRight = current.x + current.width;
  var anchorBottom = current.y + current.height;
  return {
    x: Math.round(utils.clamp(anchorRight - width, workArea.x + margin, workArea.x + workArea.width - width - margin)),
    y: Math.round(utils.clamp(anchorBottom - height, workArea.y + margin, workArea.y + workArea.height - height - margin)),
    width: width,
    height: height
  };
};

WindowManager.prototype.expand = function expand() {
  var settings;
  var current;
  var display;
  var target;
  if (!this.isAlive()) {
    return;
  }
  if (this._collapseTimer) {
    clearTimeout(this._collapseTimer);
    this._collapseTimer = null;
  }
  if (this.mode === 'expanded' && this.win.isVisible()) {
    this.win.focus();
    return;
  }
  settings = this.settingsStore.get();
  current = this.win.getBounds();
  this.collapsedBounds = {
    x: current.x,
    y: current.y,
    width: current.width,
    height: current.height
  };
  display = screen.getDisplayMatching(current);
  target = this.ensureExpandedBounds(current, display);
  this.mode = 'expanded';
  this.win.setResizable(true);
  this.win.setBounds(target);
  this.win.setResizable(false);
  this.win.setAlwaysOnTop(settings.alwaysOnTop, 'floating');
  if (!this.win.isVisible()) {
    this.win.show();
  }
  this.sendMode();
  this.win.focus();
};

WindowManager.prototype.collapse = function collapse(hideAfter) {
  var self = this;
  var current;
  var target;
  var display;
  if (!this.isAlive() || this.mode === 'collapsed') {
    return;
  }
  this.mode = 'collapsed';
  this.sendMode();
  current = this.win.getBounds();
  display = screen.getDisplayMatching(current);
  target = {
    x: Math.round(utils.clamp(
      current.x + current.width - constants.WINDOW.COLLAPSED_WIDTH,
      display.workArea.x,
      display.workArea.x + display.workArea.width - constants.WINDOW.COLLAPSED_WIDTH
    )),
    y: Math.round(utils.clamp(
      current.y + current.height - constants.WINDOW.COLLAPSED_HEIGHT,
      display.workArea.y,
      display.workArea.y + display.workArea.height - constants.WINDOW.COLLAPSED_HEIGHT
    )),
    width: constants.WINDOW.COLLAPSED_WIDTH,
    height: constants.WINDOW.COLLAPSED_HEIGHT
  };
  this._collapseTimer = setTimeout(function finishCollapse() {
    self._collapseTimer = null;
    if (!self.isAlive()) {
      return;
    }
    self.win.setBounds(target);
    if (hideAfter && self.isAlive()) {
      self.win.hide();
    }
  }, constants.WINDOW.COLLAPSE_DELAY);
};

WindowManager.prototype.toggle = function toggle() {
  if (!this.isAlive()) {
    return;
  }
  if (!this.win.isVisible()) {
    this.expand();
    return;
  }
  if (this.mode === 'expanded') {
    this.collapse(false);
  } else {
    this.expand();
  }
};

WindowManager.prototype.showExpanded = function showExpanded() {
  if (!this.isAlive()) {
    return;
  }
  if (!this.win.isVisible()) {
    this.win.show();
  }
  this.expand();
};

WindowManager.prototype.hide = function hide() {
  var self = this;
  if (!this.isAlive()) {
    return;
  }
  if (this.mode === 'expanded') {
    this.collapse(false);
    setTimeout(function hideAfterCollapse() {
      if (self.isAlive()) {
        self.win.hide();
      }
    }, constants.WINDOW.COLLAPSE_DELAY + 40);
    return;
  }
  this.win.hide();
};

WindowManager.prototype.setAlwaysOnTop = function setAlwaysOnTop(enabled) {
  if (!this.isAlive()) {
    return;
  }
  this.win.setAlwaysOnTop(enabled === true, 'floating');
};

WindowManager.prototype.broadcast = function broadcast(channel, payload) {
  if (!this.isAlive()) {
    return;
  }
  this.win.webContents.send(channel, payload);
};

WindowManager.prototype.repositionOnDisplayChange = function repositionOnDisplayChange() {
  var display;
  var bounds;
  if (!this.isAlive() || this.mode !== 'collapsed') {
    return;
  }
  display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  bounds = this.computeCollapsedBounds(display);
  this.win.setBounds(bounds);
};

module.exports = {
  WindowManager: WindowManager
};
