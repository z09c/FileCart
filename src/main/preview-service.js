'use strict';

var fs = require('fs');
var path = require('path');
var electron = require('electron');
var nativeImage = electron.nativeImage;
var jsonFile = require('./json-file');

var MAX_IMAGE_EDGE = 2560;
var THUMB_EDGE = 460;
var FULL_CACHE_LIMIT = 6;

function safeAssetName(name) {
  var base = path.basename(String(name || ''));
  if (!/^[a-z0-9][a-z0-9._-]{2,120}$/i.test(base)) {
    return '';
  }
  return base;
}

function fitSize(width, height, maxEdge) {
  var ratio = 1;
  if (width <= maxEdge && height <= maxEdge) {
    return { width: Math.max(1, width), height: Math.max(1, height), scaled: false };
  }
  ratio = Math.min(maxEdge / width, maxEdge / height);
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
    scaled: true
  };
}

function PreviewService(options) {
  var opts = options || {};
  this.cacheRoot = path.join(opts.userDataDir || process.cwd(), 'cache');
  this.imageDir = path.join(this.cacheRoot, 'images');
  this.thumbDir = path.join(this.cacheRoot, 'thumbs');
  this.thumbCache = {};
  this.fullCache = {};
  this.fullOrder = [];
  jsonFile.ensureDir(this.imageDir);
  jsonFile.ensureDir(this.thumbDir);
}

PreviewService.prototype.fullPath = function fullPath(name) {
  return path.join(this.imageDir, safeAssetName(name));
};

PreviewService.prototype.thumbPath = function thumbPath(name) {
  return path.join(this.thumbDir, safeAssetName(name));
};

PreviewService.prototype.saveImage = function saveImage(pngBuffer, hash) {
  var self = this;
  return new Promise(function executor(resolve, reject) {
    var source;
    var size;
    var fitted;
    var fullName;
    var thumbName;
    var imagePath;
    var thumbPath;
    var finalImage;
    var thumbImage;
    if (!pngBuffer || !pngBuffer.length) {
      reject(new Error('图片内容为空'));
      return;
    }
    source = nativeImage.createFromBuffer(pngBuffer);
    if (source.isEmpty()) {
      reject(new Error('无法解码剪贴板图片'));
      return;
    }
    size = source.getSize();
    fitted = fitSize(size.width, size.height, MAX_IMAGE_EDGE);
    finalImage = fitted.scaled ? source.resize({ width: fitted.width, height: fitted.height, quality: 'best' }) : source;
    fullName = 'img_' + String(hash || Date.now()).slice(0, 32) + '.png';
    thumbName = 'thumb_' + String(hash || Date.now()).slice(0, 32) + '.png';
    imagePath = self.fullPath(fullName);
    thumbPath = self.thumbPath(thumbName);
    thumbImage = source.resize({
      width: fitSize(size.width, size.height, THUMB_EDGE).width,
      height: fitSize(size.width, size.height, THUMB_EDGE).height,
      quality: 'best'
    });

    function finish() {
      self.thumbCache[thumbName] = thumbImage.toPNG().toString('base64');
      resolve({
        assetName: fullName,
        thumbName: thumbName,
        width: fitted.width,
        height: fitted.height,
        thumbWidth: thumbImage.getSize().width,
        thumbHeight: thumbImage.getSize().height,
        bytes: fs.existsSync(imagePath) ? fs.statSync(imagePath).size : 0
      });
    }

    function writeThumbThenFinish() {
      if (fs.existsSync(thumbPath)) {
        finish();
        return;
      }
      fs.writeFile(thumbPath, thumbImage.toPNG(), function onThumbWritten(thumbError) {
        if (thumbError) {
          reject(thumbError);
          return;
        }
        finish();
      });
    }

    if (fs.existsSync(imagePath)) {
      writeThumbThenFinish();
      return;
    }
    fs.writeFile(imagePath, finalImage.toPNG(), function onImageWritten(imageError) {
      if (imageError) {
        reject(imageError);
        return;
      }
      writeThumbThenFinish();
    });
  });
};

PreviewService.prototype.getThumbDataUrl = function getThumbDataUrl(name) {
  var safeName = safeAssetName(name);
  var filePath;
  var base64;
  if (!safeName) {
    return '';
  }
  if (this.thumbCache[safeName]) {
    return 'data:image/png;base64,' + this.thumbCache[safeName];
  }
  filePath = this.thumbPath(safeName);
  try {
    if (!fs.existsSync(filePath)) {
      return '';
    }
    base64 = fs.readFileSync(filePath).toString('base64');
    this.thumbCache[safeName] = base64;
    return 'data:image/png;base64,' + base64;
  } catch (error) {
    return '';
  }
};

PreviewService.prototype.touchFullCache = function touchFullCache(name) {
  var index = this.fullOrder.indexOf(name);
  if (index !== -1) {
    this.fullOrder.splice(index, 1);
  }
  this.fullOrder.push(name);
  while (this.fullOrder.length > FULL_CACHE_LIMIT) {
    delete this.fullCache[this.fullOrder.shift()];
  }
};

PreviewService.prototype.getFullDataUrl = function getFullDataUrl(name) {
  var self = this;
  var safeName = safeAssetName(name);
  return new Promise(function executor(resolve, reject) {
    var filePath;
    if (!safeName) {
      reject(new Error('无效的图片名称'));
      return;
    }
    if (self.fullCache[safeName]) {
      self.touchFullCache(safeName);
      resolve('data:image/png;base64,' + self.fullCache[safeName]);
      return;
    }
    filePath = self.fullPath(safeName);
    fs.readFile(filePath, function onRead(error, buffer) {
      var base64;
      if (error) {
        reject(error);
        return;
      }
      base64 = buffer.toString('base64');
      self.fullCache[safeName] = base64;
      self.touchFullCache(safeName);
      resolve('data:image/png;base64,' + base64);
    });
  });
};

PreviewService.prototype.removeImage = function removeImage(meta) {
  var names = [];
  if (!meta) {
    return;
  }
  if (meta.assetName) {
    names.push(this.fullPath(meta.assetName));
    delete this.fullCache[meta.assetName];
  }
  if (meta.thumbName) {
    names.push(this.thumbPath(meta.thumbName));
    delete this.thumbCache[meta.thumbName];
  }
  names.forEach(function unlink(filePath) {
    try {
      if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (error) {
      // Cache cleanup is best effort.
    }
  });
};

PreviewService.prototype.clear = function clear() {
  var self = this;
  function clearDir(dirPath) {
    var entries;
    try {
      entries = fs.readdirSync(dirPath);
    } catch (error) {
      entries = [];
    }
    entries.forEach(function removeEntry(name) {
      try {
        fs.rmSync(path.join(dirPath, name), { recursive: true, force: true });
      } catch (error) {
        // Keep clearing the remaining cache entries.
      }
    });
    jsonFile.ensureDir(dirPath);
  }
  clearDir(this.imageDir);
  clearDir(this.thumbDir);
  this.thumbCache = {};
  this.fullCache = {};
  self.fullOrder = [];
  return true;
};

PreviewService.prototype.prune = function prune(referenced) {
  var self = this;
  var keep = referenced && typeof referenced === 'object' ? referenced : {};
  return new Promise(function executor(resolve) {
    var removed = 0;

    function pruneDir(dirPath, key, next) {
      fs.readdir(dirPath, function onRead(error, entries) {
        var remaining;
        if (error || !entries) {
          next();
          return;
        }
        remaining = entries.length;
        if (!remaining) {
          next();
          return;
        }
        entries.forEach(function inspect(name) {
          var allowed = Array.isArray(keep[key]) && keep[key].indexOf(name) !== -1;
          var removal;
          if (allowed) {
            remaining -= 1;
            if (remaining === 0) {
              next();
            }
            return;
          }
          removal = path.join(dirPath, name);
          fs.rm(removal, { recursive: true, force: true }, function afterRemove(removeError) {
            if (!removeError) {
              removed += 1;
              delete self.thumbCache[name];
              delete self.fullCache[name];
            }
            remaining -= 1;
            if (remaining === 0) {
              next();
            }
          });
        });
      });
    }

    pruneDir(self.imageDir, 'images', function afterImages() {
      pruneDir(self.thumbDir, 'thumbs', function afterThumbs() {
        self.fullOrder = self.fullOrder.filter(function stillCached(name) {
          return !!self.fullCache[name];
        });
        resolve({ removed: removed });
      });
    });
  });
};

PreviewService.prototype.getStats = function getStats() {
  var self = this;
  return new Promise(function executor(resolve) {
    var stats = { images: 0, thumbs: 0, bytes: 0 };

    function scan(dirPath, key, next) {
      fs.readdir(dirPath, function onRead(error, entries) {
        var remaining;
        if (error || !entries) {
          next();
          return;
        }
        remaining = entries.length;
        if (!remaining) {
          next();
          return;
        }
        entries.forEach(function inspect(name) {
          var filePath = path.join(dirPath, name);
          fs.stat(filePath, function onStat(statError, stat) {
            if (!statError && stat && stat.isFile()) {
              stats[key] += 1;
              stats.bytes += stat.size;
            }
            remaining -= 1;
            if (remaining === 0) {
              next();
            }
          });
        });
      });
    }

    scan(self.imageDir, 'images', function afterImages() {
      scan(self.thumbDir, 'thumbs', function afterThumbs() {
        resolve({
          images: stats.images,
          thumbs: stats.thumbs,
          bytes: stats.bytes,
          root: self.cacheRoot
        });
      });
    });
  });
};

module.exports = {
  PreviewService: PreviewService
};
