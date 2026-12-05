'use strict';

(function bootstrapDataLayer() {
  var FC = window.FC = window.FC || {};

  function DataLayer(api) {
    this.api = api;
    this.drafts = [];
    this.byId = {};
    this.settings = {};
    this.filter = 'all';
    this.query = '';
    this.version = 0;
    this.lastSyncAt = Date.now();
    this._visibleCache = null;
    this._visibleVersion = -1;
    this._filterCacheKey = '';
    this._countsCache = null;
    this._countsVersion = -1;
    this._listeners = [];
  }

  DataLayer.prototype.subscribe = function subscribe(listener) {
    var self = this;
    if (typeof listener !== 'function') {
      return function noop() {};
    }
    this._listeners.push(listener);
    return function unsubscribe() {
      var index = self._listeners.indexOf(listener);
      if (index !== -1) {
        self._listeners.splice(index, 1);
      }
    };
  };

  DataLayer.prototype.emit = function emit(reason, payload) {
    var detail = payload || {};
    this._listeners.slice().forEach(function notify(listener) {
      listener(reason, detail);
    });
  };

  DataLayer.prototype.applyBootstrap = function applyBootstrap(payload) {
    this.drafts = Array.isArray(payload.drafts) ? payload.drafts : [];
    this.settings = payload.settings && typeof payload.settings === 'object' ? payload.settings : {};
    this.meta = {
      version: payload.version || '',
      platform: payload.platform || '',
      dataPath: payload.dataPath || '',
      pollInterval: payload.pollInterval || 1000,
      mode: payload.mode || 'collapsed'
    };
    this.lastSyncAt = Date.now();
    this.reindex();
    this.invalidate();
    this.emit('hydrate', { drafts: this.drafts, settings: this.settings });
  };

  DataLayer.prototype.reindex = function reindex() {
    var self = this;
    this.byId = {};
    this.drafts.forEach(function index(draft) {
      if (draft && draft.id) {
        self.byId[draft.id] = draft;
      }
    });
  };

  DataLayer.prototype.invalidate = function invalidate() {
    this.version += 1;
    this._visibleCache = null;
    this._visibleVersion = -1;
    this._filterCacheKey = '';
    this._countsCache = null;
    this._countsVersion = -1;
  };

  DataLayer.prototype.getDraft = function getDraft(id) {
    return this.byId[id] || null;
  };

  DataLayer.prototype.setDrafts = function setDrafts(drafts) {
    this.drafts = Array.isArray(drafts) ? drafts : [];
    this.reindex();
    this.lastSyncAt = Date.now();
    this.invalidate();
  };

  DataLayer.prototype.addDraft = function addDraft(draft, options) {
    if (!draft || !draft.id) {
      return null;
    }
    var existing = this.byId[draft.id];
    if (existing) {
      this.replaceDraft(draft);
      return draft;
    }
    this.drafts.unshift(draft);
    this.byId[draft.id] = draft;
    this.lastSyncAt = Date.now();
    this.invalidate();
    if (!options || options.silent !== true) {
      this.emit('add', { draft: draft });
    }
    return draft;
  };

  DataLayer.prototype.replaceDraft = function replaceDraft(draft) {
    var index;
    if (!draft || !draft.id) {
      return;
    }
    index = this.indexOf(draft.id);
    if (index === -1) {
      this.drafts.unshift(draft);
    } else {
      this.drafts[index] = draft;
    }
    this.byId[draft.id] = draft;
    this.invalidate();
  };

  DataLayer.prototype.removeDraft = function removeDraft(id) {
    var index = this.indexOf(id);
    if (index !== -1) {
      this.drafts.splice(index, 1);
    }
    delete this.byId[id];
    this.invalidate();
  };

  DataLayer.prototype.indexOf = function indexOf(id) {
    var i;
    for (i = 0; i < this.drafts.length; i += 1) {
      if (this.drafts[i].id === id) {
        return i;
      }
    }
    return -1;
  };

  DataLayer.prototype.togglePin = function togglePin(id) {
    var self = this;
    var draft = this.byId[id];
    if (!draft) {
      return Promise.reject(new Error('中转内容不存在'));
    }
    return this.api.updateDraft(id, { pinned: !draft.pinned }).then(function afterUpdate(result) {
      if (result && result.draft) {
        self.replaceDraft(result.draft);
        self.emit('update', { draft: result.draft, reason: 'pin' });
        return result.draft;
      }
      return null;
    });
  };

  DataLayer.prototype.deleteDraft = function deleteDraft(id) {
    var self = this;
    return this.api.deleteDraft(id).then(function afterDelete(result) {
      self.removeDraft(id);
      self.emit('delete', { id: id, total: result ? result.total : self.drafts.length });
      return result;
    });
  };

  DataLayer.prototype.deleteDrafts = function deleteDrafts(ids) {
    var self = this;
    return this.api.deleteDrafts(ids).then(function afterDelete(result) {
      var deleted = result && Array.isArray(result.deletedIds) ? result.deletedIds : ids;
      deleted.forEach(function removeLocal(id) {
        self.removeDraft(id);
      });
      self.emit('batch-delete', { ids: deleted, total: result ? result.total : self.drafts.length });
      return result;
    });
  };

  DataLayer.prototype.clearAll = function clearAll() {
    var self = this;
    return this.api.clearDrafts().then(function afterClear(result) {
      self.setDrafts(result && result.drafts ? result.drafts : []);
      self.emit('clear', {});
      return result;
    });
  };

  DataLayer.prototype.createNote = function createNote(text) {
    var self = this;
    return this.api.createNote(text).then(function afterCreate(result) {
      return self.ingestMutation(result, 'note');
    });
  };

  DataLayer.prototype.importFile = function importFile(payload) {
    var self = this;
    return this.api.importFile(payload).then(function afterImport(result) {
      return self.ingestMutation(result, 'file');
    });
  };

  DataLayer.prototype.ingestMutation = function ingestMutation(result, reason) {
    var self = this;
    if (!result) {
      return null;
    }
    (result.removedIds || []).forEach(function removeOld(id) {
      self.removeDraft(id);
    });
    if (result.draft) {
      if (result.duplicate && self.byId[result.draft.id]) {
        self.replaceDraft(result.draft);
      } else {
        this.addDraft(result.draft, { silent: true });
      }
      this.emit('mutate', { draft: result.draft, duplicate: !!result.duplicate, reason: reason });
    }
    return result.draft;
  };

  DataLayer.prototype.copyDraft = function copyDraft(id) {
    return this.api.copyDraft(id);
  };

  DataLayer.prototype.copyDrafts = function copyDrafts(ids) {
    return this.api.copyDrafts(ids);
  };

  DataLayer.prototype.startNativeDrag = function startNativeDrag(ids) {
    this.api.startNativeDrag(ids);
  };

  DataLayer.prototype.chooseFiles = function chooseFiles() {
    var self = this;
    return this.api.chooseFiles().then(function afterChoose(result) {
      var drafts = result && Array.isArray(result.drafts) ? result.drafts : [];
      drafts.forEach(function addImported(draft) {
        self.addDraft(draft, { silent: true });
      });
      self.invalidate();
      if (drafts.length) {
        self.emit('mutate', { reason: 'files', count: drafts.length });
      }
      return result;
    });
  };

  DataLayer.prototype.exportDraft = function exportDraft(id) {
    return this.api.exportDraft(id);
  };

  DataLayer.prototype.revealFile = function revealFile(id) {
    return this.api.revealFile(id);
  };

  DataLayer.prototype.getPreview = function getPreview(id) {
    return this.api.getPreview(id);
  };

  DataLayer.prototype.setFilter = function setFilter(filter) {
    this.filter = filter || 'all';
    this._visibleCache = null;
  };

  DataLayer.prototype.getFilter = function getFilter() {
    return this.filter;
  };

  DataLayer.prototype.setQuery = function setQuery(query) {
    this.query = String(query == null ? '' : query).replace(/^\s+|\s+$/g, '');
    this._visibleCache = null;
  };

  DataLayer.prototype.getQuery = function getQuery() {
    return this.query;
  };

  DataLayer.prototype.applyReorder = function applyReorder(ids) {
    var self = this;
    var map = {};
    var next = [];
    if (!Array.isArray(ids)) {
      return;
    }
    ids.forEach(function mark(id) {
      map[id] = true;
    });
    this.drafts.forEach(function ordered(draft) {
      if (map[draft.id]) {
        next.push(draft);
      }
    });
    this.drafts.forEach(function append(draft) {
      if (!map[draft.id]) {
        next.push(draft);
      }
    });
    this.drafts = next;
    this.invalidate();
    this.emit('reorder', { ids: ids });
    this.api.reorderDrafts(ids.map(function idOnly(item) { return item; })).catch(function ignore() {
      // A later bootstrap or clipboard event re-syncs the canonical order.
    });
  };

  DataLayer.prototype.reorderDrafts = function reorderDrafts(ids) {
    if (!Array.isArray(ids)) {
      return;
    }
    this.applyReorder(ids);
  };

  DataLayer.prototype.updateSettingsLocal = function updateSettingsLocal(settings) {
    this.settings = settings && typeof settings === 'object' ? settings : this.settings;
  };

  DataLayer.prototype.updateSettings = function updateSettings(patch) {
    var self = this;
    return this.api.updateSettings(patch).then(function afterSettings(result) {
      if (result) {
        if (result.settings) {
          self.settings = result.settings;
        }
        if (Array.isArray(result.drafts)) {
          self.setDrafts(result.drafts);
        }
        self.emit('settings', { settings: self.settings });
      }
      return result;
    });
  };

  DataLayer.prototype.resetSettings = function resetSettings() {
    var self = this;
    return this.api.resetSettings().then(function afterReset(result) {
      if (result) {
        if (result.settings) {
          self.settings = result.settings;
        }
        if (Array.isArray(result.drafts)) {
          self.setDrafts(result.drafts);
        }
        self.emit('settings', { settings: self.settings });
      }
      return result;
    });
  };

  DataLayer.prototype.matchesFilter = function matchesFilter(draft, filter) {
    if (!draft) {
      return false;
    }
    if (filter === 'all') {
      return true;
    }
    if (filter === 'pinned') {
      return draft.pinned === true;
    }
    if (filter === 'text') {
      return draft.kind !== 'link' && draft.kind !== 'image' && draft.kind !== 'file';
    }
    return draft.kind === filter;
  };

  DataLayer.prototype.matchesQuery = function matchesQuery(draft) {
    var query = this.query.toLowerCase();
    var haystack;
    if (!query) {
      return true;
    }
    haystack = [
      draft.title,
      draft.text,
      draft.summary,
      draft.kindLabel,
      draft.fileName,
      draft.kind,
      draft.file ? draft.file.name + '\n' + draft.file.path + '\n' + draft.file.ext : ''
    ].join('\n').toLowerCase();
    return haystack.indexOf(query) !== -1;
  };

  DataLayer.prototype.sortedDrafts = function sortedDrafts() {
    var order = {};
    var list;
    this.drafts.forEach(function mark(draft, index) {
      order[draft.id] = index;
    });
    list = this.drafts.slice();
    list.sort(function compare(a, b) {
      if (a.pinned && !b.pinned) {
        return -1;
      }
      if (!a.pinned && b.pinned) {
        return 1;
      }
      if (a.pinned && b.pinned) {
        return (b.pinnedAt || 0) - (a.pinnedAt || 0) || order[a.id] - order[b.id];
      }
      return order[a.id] - order[b.id];
    });
    return list;
  };

  DataLayer.prototype.getVisibleDrafts = function getVisibleDrafts() {
    var self = this;
    var key = this.version + '|' + this.filter + '|' + this.query;
    if (this._visibleCache && this._filterCacheKey === key) {
      return this._visibleCache;
    }
    this._visibleCache = this.sortedDrafts().filter(function filterDraft(draft) {
      return self.matchesFilter(draft, self.filter) && self.matchesQuery(draft);
    });
    this._filterCacheKey = key;
    this._visibleVersion = this.version;
    return this._visibleCache;
  };

  DataLayer.prototype.getCounts = function getCounts() {
    var counts;
    if (this._countsCache && this._countsVersion === this.version) {
      return this._countsCache;
    }
    counts = {
      all: this.drafts.length,
      text: 0,
      link: 0,
      image: 0,
      file: 0,
      pinned: 0
    };
    this.drafts.forEach(function count(draft) {
      if (draft.kind === 'link') {
        counts.link += 1;
      } else if (draft.kind === 'image') {
        counts.image += 1;
      } else if (draft.kind === 'file') {
        counts.file += 1;
      } else {
        counts.text += 1;
      }
      if (draft.pinned) {
        counts.pinned += 1;
      }
    });
    this._countsCache = counts;
    this._countsVersion = this.version;
    return counts;
  };

  DataLayer.prototype.getSettings = function getSettings() {
    return this.settings;
  };

  DataLayer.prototype.total = function total() {
    return this.drafts.length;
  };

  FC.DataLayer = DataLayer;
}());
