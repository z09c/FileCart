'use strict';

var path = require('path');
var jsonFile = require('./json-file');
var utils = require('./utils');
var constants = require('./constants');

var DEFAULTS = {
  captureEnabled: false,
  captureImages: true,
  captureOnStartup: false,
  alwaysOnTop: true,
  launchAtLogin: false,
  maxDrafts: 200,
  appearance: 'auto',
  accent: 'aurora',
  reduceMotion: false
};

var APPEARANCES = ['auto', 'light', 'dark'];
var ACCENTS = ['aurora', 'ocean', 'ember'];

function asBoolean(value, fallback) {
  if (typeof value === 'boolean') {
    return value;
  }
  return fallback;
}

function asNumber(value, fallback) {
  var number = Number(value);
  if (!isFinite(number)) {
    return fallback;
  }
  return utils.clamp(Math.round(number), constants.LIMITS.DRAFTS_MIN, constants.LIMITS.DRAFTS_MAX);
}

function asChoice(value, choices, fallback) {
  if (choices.indexOf(value) !== -1) {
    return value;
  }
  return fallback;
}

function sanitize(raw) {
  var input = raw && typeof raw === 'object' ? raw : {};
  return {
    captureEnabled: asBoolean(input.captureEnabled, DEFAULTS.captureEnabled),
    captureImages: asBoolean(input.captureImages, DEFAULTS.captureImages),
    captureOnStartup: asBoolean(input.captureOnStartup, DEFAULTS.captureOnStartup),
    alwaysOnTop: asBoolean(input.alwaysOnTop, DEFAULTS.alwaysOnTop),
    launchAtLogin: asBoolean(input.launchAtLogin, DEFAULTS.launchAtLogin),
    maxDrafts: asNumber(input.maxDrafts, DEFAULTS.maxDrafts),
    appearance: asChoice(input.appearance, APPEARANCES, DEFAULTS.appearance),
    accent: asChoice(input.accent, ACCENTS, DEFAULTS.accent),
    reduceMotion: asBoolean(input.reduceMotion, DEFAULTS.reduceMotion)
  };
}

function SettingsStore(options) {
  var opts = options || {};
  this.filePath = opts.filePath || path.join(opts.userDataDir || process.cwd(), 'settings.json');
  this.values = utils.extend({}, DEFAULTS);
  this.load();
}

SettingsStore.prototype.load = function load() {
  var raw = jsonFile.readJsonSync(this.filePath, {});
  this.values = sanitize(utils.extend({}, DEFAULTS, raw));
};

SettingsStore.prototype.get = function get() {
  return utils.extend({}, this.values);
};

SettingsStore.prototype.update = function update(patch) {
  var input = patch && typeof patch === 'object' ? patch : {};
  var next = utils.extend({}, this.values);
  var key;
  var allowed = Object.keys(DEFAULTS);
  for (key in input) {
    if (Object.prototype.hasOwnProperty.call(input, key) && allowed.indexOf(key) !== -1) {
      next[key] = input[key];
    }
  }
  this.values = sanitize(next);
  jsonFile.writeJsonAtomicSync(this.filePath, this.values);
  return this.get();
};

SettingsStore.prototype.reset = function reset() {
  this.values = utils.extend({}, DEFAULTS);
  jsonFile.writeJsonAtomicSync(this.filePath, this.values);
  return this.get();
};

module.exports = {
  SettingsStore: SettingsStore,
  DEFAULTS: DEFAULTS
};
