'use strict';

var fs = require('fs');
var path = require('path');
var algorithms = require('../shared/content-algorithm');
var utils = require('./utils');
var constants = require('./constants');

var TEXT_LIMIT = constants.LIMITS.NOTE_TEXT;
var IMAGE_FILE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'];
var TEXT_PREVIEW_BYTES = 512 * 1024;
var TEXT_PREVIEW_CHARS = 12000;

function DraftEngine(options) {
  var opts = options || {};
  this.previewService = opts.previewService;
}

DraftEngine.prototype.makeBase = function makeBase(kind, text, options) {
  var opts = options || {};
  var now = Date.now();
  return {
    id: utils.makeId('d'),
    signature: '',
    kind: kind,
    text: text || '',
    title: opts.title || algorithms.makeTitle(kind, text, opts),
    summary: algorithms.makeSummary(text, 240),
    source: opts.source || 'clipboard',
    fileName: opts.fileName || '',
    sourcePath: opts.sourcePath || '',
    image: null,
    file: null,
    chars: algorithms.charCount(text),
    lines: algorithms.lineCount(text),
    pinned: false,
    pinnedAt: 0,
    copyCount: 1,
    createdAt: now,
    updatedAt: now
  };
};

DraftEngine.prototype.createTextDraft = function createTextDraft(rawText, options) {
  var opts = options || {};
  var text = utils.stripNullBytes(rawText);
  var trimmed;
  var safeText;
  var kind;
  var draft;
  if (!text) {
    return null;
  }
  if (text.length > TEXT_LIMIT) {
    text = text.slice(0, TEXT_LIMIT - 1) + '\u2026';
  }
  trimmed = text.replace(/^\s+|\s+$/g, '');
  if (!trimmed) {
    return null;
  }
  safeText = text;
  kind = opts.kind || algorithms.classifyText(safeText);
  draft = this.makeBase(kind, safeText, {
    title: opts.fileName ? utils.truncate(opts.fileName, 72) : '',
    source: opts.source || 'clipboard',
    fileName: opts.fileName || ''
  });
  draft.signature = utils.hashText(safeText);
  return draft;
};

DraftEngine.prototype.createImageDraft = function createImageDraft(pngBuffer, options) {
  var self = this;
  var opts = options || {};
  var hash;
  var signature;
  var draft;
  if (!pngBuffer || !pngBuffer.length) {
    return Promise.reject(new Error('图片为空'));
  }
  hash = utils.hashBuffer(pngBuffer);
  signature = 'image:' + hash;
  draft = this.makeBase('image', '', {
    title: opts.fileName ? utils.truncate(opts.fileName, 72) : '',
    source: opts.source || 'clipboard',
    fileName: opts.fileName || '',
    sourcePath: opts.sourcePath || ''
  });
  draft.signature = signature;
  if (opts.fileName) {
    draft.title = utils.truncate(opts.fileName, 72);
  } else {
    draft.title = '剪贴板图片';
  }
  return this.previewService.saveImage(pngBuffer, hash).then(function afterSave(meta) {
    draft.image = {
      assetName: meta.assetName,
      thumbName: meta.thumbName,
      width: meta.width,
      height: meta.height,
      thumbWidth: meta.thumbWidth,
      thumbHeight: meta.thumbHeight,
      bytes: meta.bytes
    };
    draft.summary = meta.width + ' × ' + meta.height + ' 图像';
    draft.chars = 0;
    draft.lines = 0;
    return draft;
  });
};

DraftEngine.prototype.createNote = function createNote(text) {
  return this.createTextDraft(text, {
    source: 'manual',
    title: '快速便签'
  });
};

DraftEngine.prototype.createFileDraft = function createFileDraft(filePath, options) {
  var opts = options || {};
  var absolutePath;
  var stat;
  var name;
  var extension;
  var previewText = '';
  var signature;
  var draft;
  if (typeof filePath !== 'string' || !filePath) {
    throw new Error('文件路径无效');
  }
  absolutePath = path.resolve(filePath);
  try {
    stat = fs.statSync(absolutePath);
  } catch (error) {
    throw new Error('文件已不存在或无法访问');
  }
  if (!stat.isFile()) {
    throw new Error('仅支持添加文件');
  }
  name = path.basename(absolutePath).slice(0, 120);
  extension = algorithms.fileExtension(name);
  if (algorithms.isTextFileName(name, '') && stat.size <= TEXT_PREVIEW_BYTES) {
    try {
      previewText = fs.readFileSync(absolutePath, 'utf8').slice(0, TEXT_PREVIEW_CHARS);
    } catch (error) {
      previewText = '';
    }
  }
  signature = 'file:' + utils.hashText(absolutePath + ':' + stat.size + ':' + Math.round(stat.mtimeMs));
  draft = this.makeBase('file', '', {
    title: name,
    source: opts.source || 'file',
    fileName: name,
    sourcePath: absolutePath
  });
  draft.signature = signature;
  draft.file = {
    path: absolutePath,
    name: name,
    ext: extension,
    size: stat.size,
    modifiedAt: Math.round(stat.mtimeMs),
    previewText: previewText
  };
  draft.title = utils.truncate(name, 72);
  draft.summary = previewText ?
    algorithms.makeSummary(previewText, 240) :
    (extension ? extension.toUpperCase() : 'FILE') + ' 文件 · ' + utils.truncate(name, 80);
  draft.chars = 0;
  draft.lines = 0;
  return draft;
};

DraftEngine.prototype.createImageDraftFromFile = function createImageDraftFromFile(filePath, options) {
  var self = this;
  var opts = options || {};
  var absolutePath = path.resolve(filePath);
  var name = path.basename(absolutePath);
  var stat;
  var buffer;
  try {
    stat = fs.statSync(absolutePath);
    if (!stat.isFile()) {
      return Promise.reject(new Error('仅支持添加文件'));
    }
    if (stat.size > constants.LIMITS.IMPORT_IMAGE_BYTES * 2) {
      return Promise.reject(new Error('图片文件过大'));
    }
    buffer = fs.readFileSync(absolutePath);
  } catch (error) {
    return Promise.reject(new Error('文件已不存在或无法访问'));
  }
  return this.createImageDraft(buffer, {
    fileName: name,
    source: opts.source || 'file',
    sourcePath: absolutePath
  });
};

DraftEngine.prototype.importPath = function importPath(filePath, options) {
  var absolutePath;
  var name;
  var extension;
  if (typeof filePath !== 'string' || !filePath) {
    return Promise.reject(new Error('文件路径无效'));
  }
  absolutePath = path.resolve(filePath);
  name = path.basename(absolutePath);
  extension = algorithms.fileExtension(name);
  if (IMAGE_FILE_EXTENSIONS.indexOf(extension) !== -1) {
    return this.createImageDraftFromFile(absolutePath, options);
  }
  try {
    return Promise.resolve(this.createFileDraft(absolutePath, options));
  } catch (error) {
    return Promise.reject(error);
  }
};

DraftEngine.prototype.importFile = function importFile(payload) {
  var self = this;
  var input = payload && typeof payload === 'object' ? payload : {};
  var name = path.basename(utils.stripNullBytes(input.name || '')).slice(0, 120) || '导入内容';
  var mime = String(input.mime || '');
  var dataUrl = String(input.dataUrl || '');
  var text = typeof input.text === 'string' ? input.text : '';
  var isImage = input.kind === 'image' || mime.indexOf('image/') === 0;
  var base64;
  var buffer;
  if (input.kind === 'file' && input.path) {
    return self.importPath(String(input.path), {
      source: 'file'
    });
  }
  if (isImage) {
    if (!/^data:image\/(png|jpe?g|webp|gif|bmp);base64,/i.test(dataUrl)) {
      return Promise.reject(new Error('仅支持常见图片格式'));
    }
    base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    if (base64.length * 0.75 > constants.LIMITS.IMPORT_IMAGE_BYTES) {
      return Promise.reject(new Error('图片超过 16 MB'));
    }
    buffer = Buffer.from(base64, 'base64');
    if (!buffer.length) {
      return Promise.reject(new Error('图片内容为空'));
    }
    return self.createImageDraft(buffer, {
      fileName: name,
      source: 'file'
    });
  }
  if (!text || !text.replace(/\s+|\s+$/g, '')) {
    return Promise.reject(new Error('文件内容为空'));
  }
  if (Buffer.byteLength(text, 'utf8') > constants.LIMITS.IMPORT_TEXT_BYTES) {
    return Promise.reject(new Error('文本文件超过 3 MB'));
  }
  var draft = self.createTextDraft(text, {
    source: 'file',
    fileName: name
  });
  if (!draft) {
    return Promise.reject(new Error('无法读取文件内容'));
  }
  return Promise.resolve(draft);
};

DraftEngine.prototype.toPublic = function toPublic(record) {
  var copy;
  var image = null;
  var file = null;
  var available = false;
  if (!record) {
    return null;
  }
  copy = {
    id: record.id,
    kind: record.kind,
    kindLabel: algorithms.kindLabel(record.kind),
    title: record.title,
    text: record.text,
    summary: record.summary,
    source: record.source,
    fileName: record.fileName,
    sourcePath: record.sourcePath || '',
    chars: record.chars,
    lines: record.lines,
    pinned: record.pinned,
    pinnedAt: record.pinnedAt,
    copyCount: record.copyCount,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    image: null,
    file: null
  };
  if (record.kind === 'image' && record.image) {
    image = {
      width: record.image.width,
      height: record.image.height,
      thumbWidth: record.image.thumbWidth,
      thumbHeight: record.image.thumbHeight,
      bytes: record.image.bytes,
      thumbUrl: this.previewService.getThumbDataUrl(record.image.thumbName)
    };
    copy.image = image;
  }
  if (record.kind === 'file' && record.file) {
    try {
      available = fs.existsSync(record.file.path) && fs.statSync(record.file.path).isFile();
    } catch (error) {
      available = false;
    }
    file = {
      name: record.file.name,
      ext: record.file.ext,
      size: record.file.size,
      modifiedAt: record.file.modifiedAt,
      path: record.file.path,
      available: available,
      previewText: record.file.previewText || ''
    };
    copy.file = file;
  }
  return copy;
};

DraftEngine.prototype.toPublicList = function toPublicList(records) {
  var self = this;
  return records.map(function publicDraft(record) {
    return self.toPublic(record);
  });
};

DraftEngine.prototype.getPreview = function getPreview(record) {
  var self = this;
  if (!record) {
    return Promise.reject(new Error('中转内容不存在'));
  }
  if (record.kind === 'file') {
    return Promise.resolve({
      id: record.id,
      kind: record.kind,
      dataUrl: '',
      text: record.file && record.file.previewText ? record.file.previewText : ''
    });
  }
  if (record.kind !== 'image' || !record.image) {
    return Promise.resolve({
      id: record.id,
      kind: record.kind,
      dataUrl: '',
      text: record.text
    });
  }
  return this.previewService.getFullDataUrl(record.image.assetName).then(function withUrl(url) {
    return {
      id: record.id,
      kind: record.kind,
      dataUrl: url,
      width: record.image.width,
      height: record.image.height
    };
  });
};

DraftEngine.prototype.disposeDraft = function disposeDraft(record) {
  if (record && record.kind === 'image' && record.image) {
    this.previewService.removeImage(record.image);
  }
};

module.exports = {
  DraftEngine: DraftEngine
};
