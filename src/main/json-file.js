'use strict';

var fs = require('fs');
var path = require('path');

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function backupCorruptFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) {
      return;
    }
    var stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.renameSync(filePath, filePath + '.corrupt-' + stamp);
  } catch (error) {
    // A corrupt backup must never prevent the app from starting.
  }
}

function readJsonSync(filePath, fallback) {
  var raw;
  try {
    if (!fs.existsSync(filePath)) {
      return fallback;
    }
    raw = fs.readFileSync(filePath, 'utf8');
    if (!raw) {
      return fallback;
    }
    return JSON.parse(raw);
  } catch (error) {
    backupCorruptFile(filePath);
    return fallback;
  }
}

function writeJsonAtomicSync(filePath, value) {
  var dir = path.dirname(filePath);
  var tempPath = filePath + '.tmp-' + process.pid + '-' + Date.now();
  ensureDir(dir);
  fs.writeFileSync(tempPath, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

function writeJsonAtomic(filePath, value, callback) {
  var dir = path.dirname(filePath);
  var tempPath = filePath + '.tmp-' + process.pid + '-' + Date.now();
  var done = typeof callback === 'function' ? callback : function noop() {};
  ensureDir(dir);
  fs.writeFile(tempPath, JSON.stringify(value, null, 2), 'utf8', function onWrite(error) {
    if (error) {
      done(error);
      return;
    }
    fs.rename(tempPath, filePath, function onRename(renameError) {
      done(renameError || null);
    });
  });
}

module.exports = {
  ensureDir: ensureDir,
  readJsonSync: readJsonSync,
  writeJsonAtomicSync: writeJsonAtomicSync,
  writeJsonAtomic: writeJsonAtomic
};
