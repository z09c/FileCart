'use strict';

var crypto = require('crypto');

function extend(target) {
  var sources = Array.prototype.slice.call(arguments, 1);
  var i;
  var source;
  var key;
  for (i = 0; i < sources.length; i += 1) {
    source = sources[i];
    if (!source) {
      continue;
    }
    for (key in source) {
      if (Object.prototype.hasOwnProperty.call(source, key)) {
        target[key] = source[key];
      }
    }
  }
  return target;
}

function clamp(value, min, max) {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

function hashText(text) {
  return crypto.createHash('sha256').update('text\u0000' + text, 'utf8').digest('hex');
}

function hashBuffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function randomToken(length) {
  return crypto.randomBytes(length).toString('hex');
}

function makeId(prefix) {
  return prefix + '_' + Date.now().toString(36) + '_' + randomToken(4);
}

function debounce(fn, wait) {
  var timer = null;
  return function debounced() {
    var context = this;
    var args = arguments;
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(function run() {
      timer = null;
      fn.apply(context, args);
    }, wait);
  };
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function truncate(value, max) {
  var text = String(value == null ? '' : value);
  if (text.length <= max) {
    return text;
  }
  return text.slice(0, max - 1) + '\u2026';
}

function stripNullBytes(value) {
  return String(value == null ? '' : value).replace(/\u0000/g, '');
}

function fileExists(fs, filePath) {
  try {
    return fs.existsSync(filePath);
  } catch (error) {
    return false;
  }
}

module.exports = {
  extend: extend,
  clamp: clamp,
  hashText: hashText,
  hashBuffer: hashBuffer,
  randomToken: randomToken,
  makeId: makeId,
  debounce: debounce,
  isPlainObject: isPlainObject,
  truncate: truncate,
  stripNullBytes: stripNullBytes,
  fileExists: fileExists
};
