'use strict';

var path = require('path');
var jsonFile = require('./json-file');
var utils = require('./utils');
var constants = require('./constants');

function DraftStore(options) {
  var opts = options || {};
  this.filePath = opts.filePath || path.join(opts.userDataDir || process.cwd(), 'data', 'drafts.json');
  this.maxDrafts = opts.maxDrafts || 200;
  this.onDropDraft = typeof opts.onDropDraft === 'function' ? opts.onDropDraft : null;
  this.records = [];
  this.byId = {};
  this.bySignature = {};
  this._saveTimer = null;
  this._saving = false;
  this._saveAgain = false;
  this.load();
}

DraftStore.prototype.load = function load() {
  var payload = jsonFile.readJsonSync(this.filePath, {});
  var rawDrafts = payload && Array.isArray(payload.drafts) ? payload.drafts : [];
  var drafts = [];
  var seen = {};
  var i;
  var draft;
  for (i = 0; i < rawDrafts.length; i += 1) {
    draft = this.normalizeStored(rawDrafts[i]);
    if (!draft || seen[draft.id]) {
      continue;
    }
    seen[draft.id] = true;
    drafts.push(draft);
  }
  drafts.sort(function newestFirst(a, b) {
    return b.createdAt - a.createdAt;
  });
  this.records = drafts;
  this.reindex();
  this.enforceLimit(this.maxDrafts);
};

DraftStore.prototype.normalizeStored = function normalizeStored(raw) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  if (raw.kind === 'image') {
    if (!raw.image || !raw.image.assetName || !raw.image.thumbName) {
      return null;
    }
  } else if (raw.kind === 'file') {
    if (!raw.file || !raw.file.name || !raw.file.path) {
      return null;
    }
  } else if (typeof raw.text !== 'string' || !raw.text) {
    return null;
  }
  return {
    id: typeof raw.id === 'string' ? raw.id : utils.makeId('d'),
    signature: typeof raw.signature === 'string' ? raw.signature : '',
    kind: typeof raw.kind === 'string' ? raw.kind : 'text',
    text: typeof raw.text === 'string' ? raw.text : '',
    title: utils.truncate(raw.title || '未命名内容', constants.LIMITS.TITLE),
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    source: typeof raw.source === 'string' ? raw.source : 'clipboard',
    fileName: typeof raw.fileName === 'string' ? raw.fileName : '',
    sourcePath: typeof raw.sourcePath === 'string' ? raw.sourcePath : '',
    image: raw.kind === 'image' ? {
      assetName: raw.image.assetName,
      thumbName: raw.image.thumbName,
      width: Math.max(1, Number(raw.image.width) || 1),
      height: Math.max(1, Number(raw.image.height) || 1),
      thumbWidth: Math.max(1, Number(raw.image.thumbWidth) || 1),
      thumbHeight: Math.max(1, Number(raw.image.thumbHeight) || 1),
      bytes: Math.max(0, Number(raw.image.bytes) || 0)
    } : null,
    file: raw.kind === 'file' ? {
      path: String(raw.file.path),
      name: String(raw.file.name).slice(0, 160),
      ext: typeof raw.file.ext === 'string' ? raw.file.ext.slice(0, 16) : '',
      size: Math.max(0, Number(raw.file.size) || 0),
      modifiedAt: Math.max(0, Number(raw.file.modifiedAt) || 0),
      previewText: typeof raw.file.previewText === 'string' ? raw.file.previewText.slice(0, 12000) : ''
    } : null,
    chars: Math.max(0, Number(raw.chars) || 0),
    lines: Math.max(0, Number(raw.lines) || 0),
    pinned: raw.pinned === true,
    pinnedAt: Number(raw.pinnedAt) || 0,
    copyCount: Math.max(1, Number(raw.copyCount) || 1),
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || Date.now()
  };
};

DraftStore.prototype.reindex = function reindex() {
  var self = this;
  this.byId = {};
  this.bySignature = {};
  this.records.forEach(function index(record) {
    self.byId[record.id] = record;
    if (record.signature) {
      self.bySignature[record.signature] = record;
    }
  });
};

DraftStore.prototype.getAll = function getAll() {
  return this.records.slice();
};

DraftStore.prototype.getById = function getById(id) {
  return this.byId[id] || null;
};

DraftStore.prototype.findBySignature = function findBySignature(signature) {
  if (!signature) {
    return null;
  }
  return this.bySignature[signature] || null;
};

DraftStore.prototype.add = function add(draft) {
  var existing;
  if (!draft || !draft.id) {
    return { added: false, duplicate: false, draft: null, removed: [] };
  }
  existing = this.findBySignature(draft.signature);
  if (existing) {
    existing.copyCount += 1;
    existing.updatedAt = Date.now();
    this.schedulePersist();
    return { added: false, duplicate: true, draft: existing, removed: [] };
  }
  this.records.unshift(draft);
  this.byId[draft.id] = draft;
  if (draft.signature) {
    this.bySignature[draft.signature] = draft;
  }
  this.schedulePersist();
  return {
    added: true,
    duplicate: false,
    draft: draft,
    removed: this.enforceLimit(this.maxDrafts)
  };
};

DraftStore.prototype.update = function update(id, patch) {
  var record = this.byId[id];
  var input = patch && typeof patch === 'object' ? patch : {};
  if (!record) {
    return null;
  }
  if (typeof input.pinned === 'boolean') {
    record.pinned = input.pinned;
    record.pinnedAt = input.pinned ? Date.now() : 0;
  }
  if (typeof input.title === 'string' && input.title.replace(/\s+/g, ' ')) {
    record.title = utils.truncate(input.title.replace(/^\s+|\s+$/g, ''), constants.LIMITS.TITLE);
  }
  if (typeof input.group === 'string' && input.group) {
    record.group = utils.truncate(input.group, 40);
  }
  record.updatedAt = Date.now();
  this.schedulePersist();
  return record;
};

DraftStore.prototype.remove = function remove(id) {
  var record = this.byId[id];
  var index;
  if (!record) {
    return null;
  }
  index = this.records.indexOf(record);
  if (index !== -1) {
    this.records.splice(index, 1);
  }
  delete this.byId[id];
  if (record.signature) {
    delete this.bySignature[record.signature];
  }
  this.schedulePersist();
  return record;
};

DraftStore.prototype.clear = function clear() {
  var removed = this.records.slice();
  this.records = [];
  this.byId = {};
  this.bySignature = {};
  this.schedulePersist();
  return removed;
};

DraftStore.prototype.reorder = function reorder(ids) {
  var self = this;
  var order = {};
  var next = [];
  if (!Array.isArray(ids)) {
    return false;
  }
  ids.forEach(function mark(id, index) {
    if (typeof id === 'string' && self.byId[id]) {
      order[id] = index;
    }
  });
  this.records.forEach(function sortable(record) {
    if (Object.prototype.hasOwnProperty.call(order, record.id)) {
      next.push(record);
    }
  });
  next.sort(function byIncoming(a, b) {
    return order[a.id] - order[b.id];
  });
  this.records.forEach(function appendMissing(record) {
    if (next.indexOf(record) === -1) {
      next.push(record);
    }
  });
  this.records = next;
  this.schedulePersist();
  return true;
};

DraftStore.prototype.enforceLimit = function enforceLimit(max) {
  var limit = utils.clamp(Number(max) || 200, constants.LIMITS.DRAFTS_MIN, constants.LIMITS.DRAFTS_MAX);
  var removed = [];
  var i;
  var record;
  this.maxDrafts = limit;
  for (i = this.records.length - 1; i >= 0 && this.records.length > limit; i -= 1) {
    record = this.records[i];
    if (record.pinned) {
      continue;
    }
    this.records.splice(i, 1);
    delete this.byId[record.id];
    if (record.signature) {
      delete this.bySignature[record.signature];
    }
    removed.push(record);
  }
  if (removed.length) {
    this.schedulePersist();
    if (this.onDropDraft) {
      removed.forEach(this.onDropDraft);
    }
  }
  return removed;
};

DraftStore.prototype.schedulePersist = function schedulePersist() {
  var self = this;
  if (this._saveTimer) {
    clearTimeout(this._saveTimer);
  }
  this._saveTimer = setTimeout(function saveLater() {
    self._saveTimer = null;
    self.persist();
  }, 220);
};

DraftStore.prototype.snapshot = function snapshot() {
  return {
    version: 1,
    savedAt: Date.now(),
    drafts: this.records
  };
};

DraftStore.prototype.persist = function persist() {
  var self = this;
  if (this._saving) {
    this._saveAgain = true;
    return;
  }
  this._saving = true;
  this._saveAgain = false;
  jsonFile.writeJsonAtomic(this.filePath, this.snapshot(), function afterWrite() {
    self._saving = false;
    if (self._saveAgain) {
      self.persist();
    }
  });
};

DraftStore.prototype.flushSync = function flushSync() {
  if (this._saveTimer) {
    clearTimeout(this._saveTimer);
    this._saveTimer = null;
  }
  try {
    jsonFile.writeJsonAtomicSync(this.filePath, this.snapshot());
  } catch (error) {
    // Quit must not be blocked by a disk write failure.
  }
};

module.exports = {
  DraftStore: DraftStore
};
