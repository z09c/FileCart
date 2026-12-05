'use strict';

var fs = require('fs');
var path = require('path');
var electron = require('electron');
var clipboard = electron.clipboard;
var nativeImage = electron.nativeImage;
var utils = require('./utils');
var constants = require('./constants');

var DRAG_DIR_MAX_AGE = 24 * 60 * 60 * 1000;

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function sanitizeName(value, extension) {
  var name = String(value || 'transfer-item')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^\s+|\s+$/g, '')
    .slice(0, 80) || 'transfer-item';
  var suffix = extension ? '.' + extension : '';
  if (suffix && name.toLowerCase().slice(-suffix.length) !== suffix.toLowerCase()) {
    name += suffix;
  }
  return name;
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function bytesLabel(bytes) {
  var size = Number(bytes) || 0;
  if (size < 1024) {
    return size + ' B';
  }
  if (size < 1024 * 1024) {
    return (size / 1024).toFixed(1) + ' KB';
  }
  return (size / (1024 * 1024)).toFixed(1) + ' MB';
}

function TransferService(options) {
  var opts = options || {};
  this.previewService = opts.previewService;
  this.userDataDir = opts.userDataDir || process.cwd();
  this.dragRoot = path.join(this.userDataDir, 'drag-out');
  this.iconPath = opts.iconPath || '';
  ensureDir(this.dragRoot);
  this.pruneDragDirs();
}

TransferService.prototype.pruneDragDirs = function pruneDragDirs() {
  var self = this;
  var cutoff = Date.now() - DRAG_DIR_MAX_AGE;
  try {
    fs.readdirSync(this.dragRoot).forEach(function inspect(name) {
      var dirPath = path.join(self.dragRoot, name);
      try {
        var stat = fs.statSync(dirPath);
        if (stat.isDirectory() && stat.mtimeMs < cutoff) {
          fs.rmSync(dirPath, { recursive: true, force: true });
        }
      } catch (error) {
        // Pruning is opportunistic.
      }
    });
  } catch (error) {
    // The drag-out cache can be recreated on demand.
  }
};

TransferService.prototype.imageForRecord = function imageForRecord(record) {
  if (!record || record.kind !== 'image' || !record.image) {
    return null;
  }
  try {
    if (record.sourcePath && fs.existsSync(record.sourcePath)) {
      var sourceImage = nativeImage.createFromPath(record.sourcePath);
      if (!sourceImage.isEmpty()) {
        return sourceImage;
      }
    }
    var cachePath = this.previewService.fullPath(record.image.assetName);
    var image = nativeImage.createFromPath(cachePath);
    return image.isEmpty() ? null : image;
  } catch (error) {
    return null;
  }
};

TransferService.prototype.singleClipboardCopy = function singleClipboardCopy(record) {
  if (record.kind === 'image') {
    var image = this.imageForRecord(record);
    if (!image) {
      throw new Error('图片缓存已丢失');
    }
    clipboard.writeImage(image);
    return { copied: 1 };
  }
  if (record.kind === 'file' && record.file) {
    clipboard.writeText(record.file.path);
    return { copied: 1 };
  }
  clipboard.writeText(String(record.text || ''));
  return { copied: 1 };
};

TransferService.prototype.copyRecords = function copyRecords(records) {
  var self = this;
  var list = Array.isArray(records) ? records : [];
  var htmlParts = [];
  var textParts = [];
  var tasks;
  if (!list.length) {
    return Promise.reject(new Error('请先选择要复制的内容'));
  }
  if (list.length === 1) {
    try {
      return Promise.resolve(this.singleClipboardCopy(list[0]));
    } catch (error) {
      return Promise.reject(error);
    }
  }
  tasks = list.map(function toPayload(record, index) {
    if (record.kind === 'image' && record.image) {
      return self.previewService.getFullDataUrl(record.image.assetName).then(function withImage(dataUrl) {
        var width = record.image.width || 1;
        var height = record.image.height || 1;
        htmlParts[index] = '<figure style="margin:0 0 14px;"><img src="' + dataUrl +
          '" alt="' + escapeHtml(record.title || '图片') +
          '" style="max-width:100%;border-radius:12px;" /><figcaption style="font-size:12px;color:#80889c;margin-top:6px;">' +
          escapeHtml(record.title || '图片') + ' · ' + width + ' × ' + height + '</figcaption></figure>';
        textParts[index] = '[图片 ' + width + ' × ' + height + '] ' + String(record.title || '');
      }).catch(function imageFallback() {
        htmlParts[index] = '<p style="color:#80889c;">[图片预览不可用] ' + escapeHtml(record.title || '') + '</p>';
        textParts[index] = '[图片] ' + String(record.title || '');
      });
    }
    if (record.kind === 'file' && record.file) {
      var fileInfo = record.file;
      htmlParts[index] = '<div style="margin:0 0 12px;padding:10px 12px;border:1px solid #e1e5ef;border-radius:10px;">' +
        '<strong>' + escapeHtml(fileInfo.name) + '</strong><br /><span style="font-size:12px;color:#80889c;">' +
        escapeHtml(fileInfo.path) + ' · ' + bytesLabel(fileInfo.size) + '</span></div>';
      textParts[index] = '【文件】' + fileInfo.name + '\n' + fileInfo.path;
      return Promise.resolve();
    }
    if (record.kind === 'link') {
      htmlParts[index] = '<p style="margin:0 0 12px;"><a href="' + escapeHtml(record.text) + '">' +
        escapeHtml(record.text) + '</a></p>';
      textParts[index] = String(record.text || '');
      return Promise.resolve();
    }
    if (record.kind === 'code' || record.kind === 'command') {
      htmlParts[index] = '<pre style="margin:0 0 12px;padding:12px;background:#f2f4fa;border-radius:10px;white-space:pre-wrap;font-family:Consolas,monospace;">' +
        escapeHtml(record.text) + '</pre>';
      textParts[index] = String(record.text || '');
      return Promise.resolve();
    }
    htmlParts[index] = '<div style="margin:0 0 12px;white-space:pre-wrap;line-height:1.65;">' +
      escapeHtml(record.text) + '</div>';
    textParts[index] = String(record.text || '');
    return Promise.resolve();
  });

  return Promise.all(tasks).then(function afterTasks() {
    var text = textParts.filter(function notEmpty(part) { return part !== undefined; }).join('\n\n');
    var html = '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;font-size:14px;color:#202633;line-height:1.65;">' +
      htmlParts.join('') + '</div>';
    if (html.length > 24 * 1024 * 1024) {
      clipboard.writeText(text);
    } else {
      clipboard.write({ text: text, html: html });
    }
    return { copied: list.length };
  });
};

TransferService.prototype.createDragDir = function createDragDir() {
  var dir = path.join(this.dragRoot, 'drag_' + Date.now() + '_' + utils.randomToken(4));
  ensureDir(dir);
  return dir;
};

TransferService.prototype.getDragFiles = function getDragFiles(records) {
  var self = this;
  var list = Array.isArray(records) ? records.slice(0, constants.LIMITS.MAX_DRAG_ITEMS) : [];
  var dir;
  var usedNames = {};
  var files = [];
  if (!list.length) {
    return Promise.reject(new Error('没有可拖出的内容'));
  }
  dir = this.createDragDir();

  function uniqueName(desired, extension) {
    var base = sanitizeName(desired, '');
    var name;
    var stem;
    var ext = extension ? '.' + extension : '';
    var counter = 2;
    if (extension && base.toLowerCase().slice(-(extension.length + 1)) === '.' + extension.toLowerCase()) {
      base = base.slice(0, -(extension.length + 1));
    }
    name = sanitizeName(base, extension);
    stem = name;
    while (usedNames[name.toLowerCase()]) {
      stem = sanitizeName(base + '-' + counter, '');
      name = stem + ext;
      counter += 1;
    }
    usedNames[name.toLowerCase()] = true;
    return path.join(dir, name);
  }

  list.forEach(function collect(record, index) {
    var targetPath;
    var sourcePath;
    if (record.kind === 'file' && record.file) {
      if (fs.existsSync(record.file.path)) {
        files.push(record.file.path);
      }
      return;
    }
    if (record.kind === 'image' && record.image) {
      sourcePath = record.sourcePath && fs.existsSync(record.sourcePath) ? record.sourcePath : '';
      if (sourcePath) {
        files.push(sourcePath);
        return;
      }
      targetPath = uniqueName(record.title || ('image-' + (index + 1)), 'png');
      try {
        fs.copyFileSync(self.previewService.fullPath(record.image.assetName), targetPath);
        files.push(targetPath);
      } catch (error) {
        // Skip a missing image rather than failing the whole drag.
      }
      return;
    }
    targetPath = uniqueName(record.title || ('text-' + (index + 1)), 'txt');
    try {
      fs.writeFileSync(targetPath, String(record.text || ''), 'utf8');
      files.push(targetPath);
    } catch (error) {
      // Skip this item and continue.
    }
  });

  return Promise.resolve({
    files: files,
    directory: dir
  });
};

TransferService.prototype.beginDrag = function beginDrag(event, records) {
  var self = this;
  return this.getDragFiles(records).then(function withFiles(result) {
    if (!result.files.length) {
      throw new Error('内容已失效，无法拖出');
    }
    event.sender.startDrag({
      files: result.files,
      icon: self.iconPath || path.join(process.cwd(), 'assets', 'tray.png')
    });
    return { started: true, count: result.files.length };
  });
};

module.exports = {
  TransferService: TransferService
};
