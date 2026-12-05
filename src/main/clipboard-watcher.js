'use strict';

var electron = require('electron');
var clipboard = electron.clipboard;
var utils = require('./utils');

var POLL_INTERVAL = 1000;
var IMAGE_PROBE_EDGE = 40;

function ClipboardWatcher(options) {
  var opts = options || {};
  this.settingsStore = opts.settingsStore;
  this.engine = opts.engine;
  this.onDraft = typeof opts.onDraft === 'function' ? opts.onDraft : function noop() {};
  this.onError = typeof opts.onError === 'function' ? opts.onError : function noop() {};
  this.timer = null;
  this.started = false;
  this._primed = false;
  this._paused = false;
  this.lastTextSignature = '';
  this.lastImageSignature = '';
}

ClipboardWatcher.prototype.start = function start() {
  var self = this;
  if (this.started) {
    return;
  }
  this.started = true;
  setTimeout(function firstPoll() {
    if (self.started) {
      self.poll();
    }
  }, 650);
  this.timer = setInterval(function tick() {
    self.poll();
  }, POLL_INTERVAL);
};

ClipboardWatcher.prototype.stop = function stop() {
  this.started = false;
  if (this.timer) {
    clearInterval(this.timer);
    this.timer = null;
  }
};

ClipboardWatcher.prototype.isEnabled = function isEnabled() {
  var settings = this.settingsStore.get();
  return settings.captureEnabled === true;
};

ClipboardWatcher.prototype.probeImage = function probeImage(image) {
  var probe;
  var size;
  try {
    size = image.getSize();
    if (!size.width || !size.height) {
      return '';
    }
    if (size.width > IMAGE_PROBE_EDGE) {
      probe = image.resize({
        width: IMAGE_PROBE_EDGE,
        height: Math.max(1, Math.round(size.height * IMAGE_PROBE_EDGE / size.width)),
        quality: 'good'
      });
    } else {
      probe = image;
    }
    return utils.hashBuffer(probe.toBitmap());
  } catch (error) {
    return '';
  }
};

ClipboardWatcher.prototype.readCurrent = function readCurrent() {
  var text = '';
  var image = null;
  try {
    text = clipboard.readText() || '';
  } catch (error) {
    text = '';
  }
  try {
    image = clipboard.readImage();
    if (image.isEmpty()) {
      image = null;
    }
  } catch (error) {
    image = null;
  }
  return {
    text: text,
    image: image,
    textSignature: text ? utils.hashText(text) : '',
    imageSignature: image ? this.probeImage(image) : ''
  };
};

ClipboardWatcher.prototype.poll = function poll() {
  var self = this;
  var settings = this.settingsStore.get();
  var current;
  var textChanged;
  var imageChanged;
  var previousText;
  var previousImage;

  if (!settings.captureEnabled) {
    this._paused = true;
    return;
  }

  if (this._paused) {
    this._paused = false;
    this.baseline();
    return;
  }

  try {
    current = this.readCurrent();
  } catch (error) {
    this.onError(error);
    return;
  }

  if (!this._primed) {
    this._primed = true;
    if (!settings.captureOnStartup) {
      this.lastTextSignature = current.textSignature;
      this.lastImageSignature = current.imageSignature;
      return;
    }
  }

  textChanged = !!current.textSignature && current.textSignature !== this.lastTextSignature;
  imageChanged = !!current.imageSignature && current.imageSignature !== this.lastImageSignature;

  previousText = this.lastTextSignature;
  previousImage = this.lastImageSignature;
  this.lastTextSignature = current.textSignature;
  this.lastImageSignature = current.imageSignature;


  if (imageChanged && settings.captureImages) {
    try {
      if (!current.image) {
        return;
      }
      this.engine.createImageDraft(current.image.toPNG(), {
        source: 'clipboard'
      }).then(function afterImage(draft) {
        if (draft) {
          self.onDraft(draft);
        }
      }).catch(function imageError(error) {
        self.lastImageSignature = previousImage;
        self.onError(error);
      });
    } catch (error) {
      this.lastImageSignature = previousImage;
      this.onError(error);
    }
    return;
  }

  if (textChanged) {
    try {
      var draft = this.engine.createTextDraft(current.text, {
        source: 'clipboard'
      });
      if (draft) {
        this.onDraft(draft);
      }
    } catch (textError) {
      this.onError(textError);
    }
  }
};

ClipboardWatcher.prototype.baseline = function baseline() {
  var current;
  try {
    current = this.readCurrent();
    this.lastTextSignature = current.textSignature;
    this.lastImageSignature = current.imageSignature;
    this._primed = true;
  } catch (error) {
    this.onError(error);
  }
};

module.exports = {
  ClipboardWatcher: ClipboardWatcher,
  POLL_INTERVAL: POLL_INTERVAL
};
