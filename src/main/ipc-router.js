'use strict';

var fs = require('fs');
var path = require('path');
var electron = require('electron');
var ipcMain = electron.ipcMain;
var dialog = electron.dialog;
var shell = electron.shell;
var constants = require('./constants');
var utils = require('./utils');

function safeFileName(value, extension) {
  var name = String(value || 'filecart-draft').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  var suffix;
  if (!name) {
    name = 'filecart-draft';
  }
  name = name.slice(0, 80);
  if (extension) {
    suffix = '.' + extension.toLowerCase();
    if (name.toLowerCase().slice(-suffix.length) !== suffix) {
      name += '.' + extension;
    }
  }
  return name;
}

function IpcRouter(options) {
  var opts = options || {};
  this.app = opts.app;
  this.windowManager = opts.windowManager;
  this.store = opts.store;
  this.engine = opts.engine;
  this.previewService = opts.previewService;
  this.filePreviewService = opts.filePreviewService;
  this.transferService = opts.transferService;
  this.settingsStore = opts.settingsStore;
  this.registered = false;
}

IpcRouter.prototype.listPublic = function listPublic() {
  return this.engine.toPublicList(this.store.getAll());
};

IpcRouter.prototype.recordOrThrow = function recordOrThrow(id) {
  var record = this.store.getById(String(id || ''));
  if (!record) {
    throw new Error('中转内容不存在或已被移除');
  }
  return record;
};

IpcRouter.prototype.recordsByIds = function recordsByIds(ids) {
  var self = this;
  var unique = {};
  var records = [];
  if (!Array.isArray(ids)) {
    throw new Error('请选择要操作的内容');
  }
  ids.forEach(function collect(id) {
    var record;
    if (typeof id !== 'string' || unique[id]) {
      return;
    }
    unique[id] = true;
    record = self.store.getById(id);
    if (record) {
      records.push(record);
    }
  });
  if (records.length > constants.LIMITS.DRAFTS_MAX) {
    records = records.slice(0, constants.LIMITS.DRAFTS_MAX);
  }
  return records;
};

IpcRouter.prototype.assertSender = function assertSender(event) {
  var win = this.windowManager.getWindow();
  if (!win || win.isDestroyed() || event.sender !== win.webContents) {
    throw new Error('非法的调用来源');
  }
};

IpcRouter.prototype.applySettingsRuntime = function applySettingsRuntime(settings) {
  this.windowManager.setAlwaysOnTop(settings.alwaysOnTop);
  try {
    this.app.setLoginItemSettings({ openAtLogin: settings.launchAtLogin === true });
  } catch (error) {
    // Login item registration is unavailable on some Linux desktops.
  }
};

IpcRouter.prototype.bootstrap = function bootstrap() {
  var settings = this.settingsStore.get();
  var state = this.windowManager.getState();
  var drafts = this.listPublic();
  return {
    drafts: drafts,
    settings: settings,
    mode: state.mode,
    visible: state.visible,
    version: this.app.getVersion(),
    platform: process.platform,
    dataPath: this.app.getPath('userData'),
    pollInterval: 1000,
    limits: {
      maxDrafts: constants.LIMITS.DRAFTS_MAX,
      minDrafts: constants.LIMITS.DRAFTS_MIN
    }
  };
};

IpcRouter.prototype.cacheInfo = function cacheInfo() {
  var self = this;
  var dataBytes = 0;
  try {
    if (fs.existsSync(this.store.filePath)) {
      dataBytes = fs.statSync(this.store.filePath).size;
    }
  } catch (error) {
    dataBytes = 0;
  }
  return this.previewService.getStats().then(function withStats(stats) {
    return {
      images: stats.images,
      thumbs: stats.thumbs,
      bytes: stats.bytes,
      dataBytes: dataBytes,
      draftCount: self.store.getAll().length,
      root: stats.root
    };
  });
};

IpcRouter.prototype.pruneCache = function pruneCache() {
  var self = this;
  var refs = { images: [], thumbs: [] };
  this.store.getAll().forEach(function collect(record) {
    if (record.kind === 'image' && record.image) {
      refs.images.push(record.image.assetName);
      refs.thumbs.push(record.image.thumbName);
    }
  });
  if (this.filePreviewService) {
    this.filePreviewService.clearCache();
  }
  return this.previewService.prune(refs).then(function afterPrune() {
    return self.cacheInfo();
  });
};

IpcRouter.prototype.clearAllDrafts = function clearAllDrafts() {
  var self = this;
  var removed = this.store.clear();
  removed.forEach(function dispose(record) {
    self.engine.disposeDraft(record);
  });
  return this.listPublic();
};

IpcRouter.prototype.applySettingsPatch = function applySettingsPatch(patch) {
  var settings = this.settingsStore.update(patch);
  this.applySettingsRuntime(settings);
  this.store.enforceLimit(settings.maxDrafts);
  return {
    settings: settings,
    drafts: this.listPublic()
  };
};

IpcRouter.prototype.broadcastNewDraft = function broadcastNewDraft(record) {
  if (!record) {
    return;
  }
  this.windowManager.broadcast(constants.CHANNELS.CLIPBOARD_NEW_DRAFT, {
    draft: this.engine.toPublic(record),
    total: this.store.getAll().length
  });
};

IpcRouter.prototype.broadcastInvalidate = function broadcastInvalidate(reason) {
  this.windowManager.broadcast(constants.CHANNELS.DRAFTS_INVALIDATE, {
    drafts: this.listPublic(),
    reason: reason || 'sync'
  });
};

IpcRouter.prototype.register = function register() {
  var self = this;
  if (this.registered) {
    return;
  }
  this.registered = true;

  ipcMain.handle(constants.CHANNELS.APP_BOOTSTRAP, function onBootstrap(event) {
    self.assertSender(event);
    return self.bootstrap();
  });

  ipcMain.handle(constants.CHANNELS.WINDOW_EXPAND, function onExpand(event) {
    self.assertSender(event);
    self.windowManager.expand();
    return { mode: self.windowManager.getMode() };
  });

  ipcMain.handle(constants.CHANNELS.WINDOW_COLLAPSE, function onCollapse(event) {
    self.assertSender(event);
    self.windowManager.collapse(false);
    return { mode: self.windowManager.getMode() };
  });

  ipcMain.handle(constants.CHANNELS.WINDOW_TOGGLE, function onToggle(event) {
    self.assertSender(event);
    self.windowManager.toggle();
    return { mode: self.windowManager.getMode() };
  });

  ipcMain.handle(constants.CHANNELS.WINDOW_HIDE, function onHide(event) {
    self.assertSender(event);
    self.windowManager.hide();
    return { hidden: true };
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_CREATE_NOTE, function onCreateNote(event, text) {
    self.assertSender(event);
    var draft = self.engine.createNote(String(text || ''));
    if (!draft) {
      throw new Error('便签内容不能为空');
    }
    var result = self.store.add(draft);
    return {
      draft: self.engine.toPublic(result.draft),
      duplicate: result.duplicate,
      removedIds: result.removed.map(function idOf(record) { return record.id; }),
      total: self.store.getAll().length
    };
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_IMPORT_FILE, function onImportFile(event, payload) {
    self.assertSender(event);
    return self.engine.importFile(payload).then(function afterImport(draft) {
      var result = self.store.add(draft);
      return {
        draft: self.engine.toPublic(result.draft),
        duplicate: result.duplicate,
        removedIds: result.removed.map(function idOf(record) { return record.id; }),
        total: self.store.getAll().length
      };
    });
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_UPDATE, function onUpdate(event, id, patch) {
    self.assertSender(event);
    var record = self.recordOrThrow(id);
    var input = patch && typeof patch === 'object' ? patch : {};
    var safePatch = {};
    if (typeof input.pinned === 'boolean') {
      safePatch.pinned = input.pinned;
    }
    if (typeof input.title === 'string') {
      safePatch.title = input.title;
    }
    var updated = self.store.update(record.id, safePatch);
    return { draft: self.engine.toPublic(updated) };
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_DELETE, function onDelete(event, id) {
    self.assertSender(event);
    var record = self.recordOrThrow(id);
    self.store.remove(record.id);
    self.engine.disposeDraft(record);
    return { deleted: record.id, total: self.store.getAll().length };
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_DELETE_MANY, function onDeleteMany(event, ids) {
    self.assertSender(event);
    var records = self.recordsByIds(ids);
    records.forEach(function removeRecord(record) {
      self.store.remove(record.id);
      self.engine.disposeDraft(record);
    });
    return {
      deletedIds: records.map(function idOf(record) { return record.id; }),
      total: self.store.getAll().length
    };
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_CLEAR, function onClear(event) {
    self.assertSender(event);
    var drafts = self.clearAllDrafts();
    return { drafts: drafts, total: 0 };
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_REORDER, function onReorder(event, ids) {
    self.assertSender(event);
    if (!Array.isArray(ids)) {
      throw new Error('排序参数无效');
    }
    self.store.reorder(ids.slice(0, constants.LIMITS.DRAFTS_MAX));
    return { drafts: self.listPublic() };
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_COPY, function onCopy(event, id) {
    self.assertSender(event);
    var record = self.recordOrThrow(id);
    return self.transferService.copyRecords([record]).then(function copied(result) {
      return {
        copied: true,
        id: record.id,
        count: result.copied
      };
    });
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_COPY_MANY, function onCopyMany(event, ids) {
    self.assertSender(event);
    var records = self.recordsByIds(ids);
    if (!records.length) {
      throw new Error('请先选择要复制的内容');
    }
    return self.transferService.copyRecords(records).then(function copied(result) {
      return {
        copied: true,
        count: result.copied,
        ids: records.map(function idOf(record) { return record.id; })
      };
    });
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_PREVIEW, function onPreview(event, id) {
    self.assertSender(event);
    var record = self.recordOrThrow(id);
    return self.engine.getPreview(record);
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_FILE_PREVIEW, function onFilePreview(event, id) {
    self.assertSender(event);
    var record = self.recordOrThrow(id);
    if (!self.filePreviewService) {
      throw new Error('文件预览服务不可用');
    }
    return self.filePreviewService.getPreview(record);
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_OPEN_FILE, function onOpenFile(event, id) {
    self.assertSender(event);
    var record = self.recordOrThrow(id);
    var target = (record.file && record.file.path) || record.sourcePath || '';
    if (!target || !fs.existsSync(target)) {
      throw new Error('原始文件已不存在');
    }
    return shell.openPath(target).then(function afterOpen(error) {
      if (error) {
        throw new Error(error);
      }
      return { opened: true };
    });
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_EXPORT, function onExport(event, id) {
    self.assertSender(event);
    var record = self.recordOrThrow(id);
    var win = self.windowManager.getWindow();
    var isImage = record.kind === 'image' && record.image;
    var isFile = record.kind === 'file' && record.file;
    var extension = isImage ? 'png' : (isFile ? (record.file.ext || 'file') : 'txt');
    var defaultName = isFile ? record.file.name : safeFileName(record.title || 'filecart-transfer', extension);
    var filters = isImage ?
      [{ name: 'PNG 图片', extensions: ['png'] }] :
      (isFile ? [{ name: '文件', extensions: [extension] }] : [{ name: '文本文件', extensions: ['txt'] }]);
    return dialog.showSaveDialog(win, {
      title: '导出中转内容',
      defaultPath: path.join(self.app.getPath('downloads'), defaultName),
      buttonLabel: '导出',
      filters: filters,
      properties: ['createDirectory', 'showOverwriteConfirmation']
    }).then(function afterDialog(result) {
      if (result.canceled || !result.filePath) {
        return { canceled: true };
      }
      if (isImage) {
        if (record.sourcePath && fs.existsSync(record.sourcePath)) {
          fs.copyFileSync(record.sourcePath, result.filePath);
        } else {
          fs.copyFileSync(self.previewService.fullPath(record.image.assetName), result.filePath);
        }
      } else if (isFile) {
        if (!fs.existsSync(record.file.path)) {
          throw new Error('原始文件已移动或删除');
        }
        fs.copyFileSync(record.file.path, result.filePath);
      } else {
        fs.writeFileSync(result.filePath, String(record.text || ''), 'utf8');
      }
      return { canceled: false, filePath: result.filePath };
    });
  });

  ipcMain.handle(constants.CHANNELS.DRAFT_REVEAL_FILE, function onRevealFile(event, id) {
    self.assertSender(event);
    var record = self.recordOrThrow(id);
    var target = '';
    if (record.kind === 'file' && record.file) {
      target = record.file.path;
    } else if (record.sourcePath) {
      target = record.sourcePath;
    }
    if (!target || !fs.existsSync(target)) {
      throw new Error('原始文件已移动或删除');
    }
    shell.showItemInFolder(target);
    return { revealed: true };
  });

  ipcMain.handle(constants.CHANNELS.FILES_CHOOSE, function onChooseFiles(event) {
    self.assertSender(event);
    var win = self.windowManager.getWindow();
    return dialog.showOpenDialog(win, {
      title: '添加文件到中转站',
      buttonLabel: '添加到中转站',
      properties: ['openFile', 'multiSelections']
    }).then(function afterDialog(result) {
      var paths = result.canceled ? [] : result.filePaths.slice(0, constants.LIMITS.MAX_IMPORT_FILES);
      var imported = [];
      var failures = 0;

      function next(index) {
        if (index >= paths.length) {
          return Promise.resolve({
            drafts: imported,
            failures: failures,
            total: self.store.getAll().length
          });
        }
        return self.engine.importPath(paths[index], { source: 'file' }).then(function afterImport(draft) {
          var addResult = self.store.add(draft);
          imported.push(self.engine.toPublic(addResult.draft));
          return next(index + 1);
        }).catch(function importFailed() {
          failures += 1;
          return next(index + 1);
        });
      }

      return next(0);
    });
  });

  ipcMain.on(constants.CHANNELS.DRAFT_DRAG_OUT, function onDragOut(event, ids) {
    try {
      self.assertSender(event);
      var records = self.recordsByIds(ids);
      if (!records.length) {
        throw new Error('请选择要拖出的内容');
      }
      self.transferService.beginDrag(event, records).catch(function dragFailed(error) {
        self.windowManager.broadcast(constants.CHANNELS.DRAFT_DRAG_RESULT, {
          ok: false,
          message: error && error.message ? error.message : '拖出失败'
        });
      });
    } catch (error) {
      self.windowManager.broadcast(constants.CHANNELS.DRAFT_DRAG_RESULT, {
        ok: false,
        message: error && error.message ? error.message : '拖出失败'
      });
    }
  });

  ipcMain.handle(constants.CHANNELS.SETTINGS_GET, function onSettingsGet(event) {
    self.assertSender(event);
    return { settings: self.settingsStore.get() };
  });

  ipcMain.handle(constants.CHANNELS.SETTINGS_UPDATE, function onSettingsUpdate(event, patch) {
    self.assertSender(event);
    return self.applySettingsPatch(patch);
  });

  ipcMain.handle(constants.CHANNELS.SETTINGS_RESET, function onSettingsReset(event) {
    self.assertSender(event);
    var settings = self.settingsStore.reset();
    self.applySettingsRuntime(settings);
    self.store.enforceLimit(settings.maxDrafts);
    return { settings: settings, drafts: self.listPublic() };
  });

  ipcMain.handle(constants.CHANNELS.CACHE_INFO, function onCacheInfo(event) {
    self.assertSender(event);
    return self.cacheInfo();
  });

  ipcMain.handle(constants.CHANNELS.CACHE_CLEAR, function onCacheClear(event) {
    self.assertSender(event);
    return self.pruneCache();
  });

  ipcMain.handle(constants.CHANNELS.APP_OPEN_EXTERNAL, function onOpenExternal(event, rawUrl) {
    self.assertSender(event);
    var target;
    try {
      target = new URL(String(rawUrl || ''));
    } catch (error) {
      throw new Error('链接格式无效');
    }
    if (constants.SAFE_EXTERNAL_PROTOCOLS.indexOf(target.protocol) === -1) {
      throw new Error('出于安全考虑，仅允许打开 http、https 或 mailto 链接');
    }
    return shell.openExternal(target.toString()).then(function opened() {
      return { opened: true };
    });
  });

  ipcMain.handle(constants.CHANNELS.APP_OPEN_DATA_FOLDER, function onOpenData(event) {
    self.assertSender(event);
    return shell.openPath(self.app.getPath('userData')).then(function done(error) {
      return { opened: !error, error: error || '' };
    });
  });

  ipcMain.handle(constants.CHANNELS.APP_QUIT, function onQuit(event) {
    self.assertSender(event);
    self.app.isQuitting = true;
    self.app.quit();
    return { quitting: true };
  });
};

module.exports = {
  IpcRouter: IpcRouter
};
