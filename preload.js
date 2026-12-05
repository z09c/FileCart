'use strict';

var electron = require('electron');
var contextBridge = electron.contextBridge;
var ipcRenderer = electron.ipcRenderer;
var webUtils = electron.webUtils;

var CHANNELS = {
  APP_BOOTSTRAP: 'app:bootstrap',
  APP_OPEN_EXTERNAL: 'app:open-external',
  APP_OPEN_DATA_FOLDER: 'app:open-data-folder',
  APP_QUIT: 'app:quit',
  WINDOW_EXPAND: 'window:expand',
  WINDOW_COLLAPSE: 'window:collapse',
  WINDOW_TOGGLE: 'window:toggle',
  WINDOW_HIDE: 'window:hide',
  WINDOW_MODE: 'window:mode',
  CLIPBOARD_NEW_DRAFT: 'clipboard:new-draft',
  DRAFT_CREATE_NOTE: 'draft:create-note',
  DRAFT_IMPORT_FILE: 'draft:import-file',
  DRAFT_UPDATE: 'draft:update',
  DRAFT_DELETE: 'draft:delete',
  DRAFT_DELETE_MANY: 'drafts:delete-many',
  DRAFT_CLEAR: 'draft:clear',
  DRAFT_REORDER: 'draft:reorder',
  DRAFT_COPY: 'draft:copy',
  DRAFT_COPY_MANY: 'drafts:copy-many',
  DRAFT_DRAG_OUT: 'drafts:drag-out',
  DRAFT_DRAG_RESULT: 'drafts:drag-result',
  DRAFT_PREVIEW: 'draft:preview',
  DRAFT_FILE_PREVIEW: 'draft:file-preview',
  DRAFT_OPEN_FILE: 'draft:open-file',
  DRAFT_EXPORT: 'draft:export',
  DRAFT_REVEAL_FILE: 'draft:reveal-file',
  FILES_CHOOSE: 'files:choose',
  DRAFTS_INVALIDATE: 'drafts:invalidate',
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
  SETTINGS_RESET: 'settings:reset',
  CACHE_INFO: 'cache:info',
  CACHE_CLEAR: 'cache:clear'
};

function invoke(channel) {
  var args = Array.prototype.slice.call(arguments, 1);
  return ipcRenderer.invoke.apply(ipcRenderer, [channel].concat(args));
}

function subscribe(channel, callback) {
  if (typeof callback !== 'function') {
    return function noopUnsubscribe() {};
  }
  function listener(event, payload) {
    callback(payload);
  }
  ipcRenderer.on(channel, listener);
  return function unsubscribe() {
    ipcRenderer.removeListener(channel, listener);
  };
}

var api = {
  bootstrap: function bootstrap() {
    return invoke(CHANNELS.APP_BOOTSTRAP);
  },
  expandWindow: function expandWindow() {
    return invoke(CHANNELS.WINDOW_EXPAND);
  },
  collapseWindow: function collapseWindow() {
    return invoke(CHANNELS.WINDOW_COLLAPSE);
  },
  toggleWindow: function toggleWindow() {
    return invoke(CHANNELS.WINDOW_TOGGLE);
  },
  hideWindow: function hideWindow() {
    return invoke(CHANNELS.WINDOW_HIDE);
  },
  copyDraft: function copyDraft(id) {
    return invoke(CHANNELS.DRAFT_COPY, String(id || ''));
  },
  copyDrafts: function copyDrafts(ids) {
    return invoke(CHANNELS.DRAFT_COPY_MANY, Array.isArray(ids) ? ids : []);
  },
  startNativeDrag: function startNativeDrag(ids) {
    ipcRenderer.send(CHANNELS.DRAFT_DRAG_OUT, Array.isArray(ids) ? ids : []);
  },
  onDragOutResult: function onDragOutResult(callback) {
    return subscribe(CHANNELS.DRAFT_DRAG_RESULT, callback);
  },
  updateDraft: function updateDraft(id, patch) {
    return invoke(CHANNELS.DRAFT_UPDATE, String(id || ''), patch || {});
  },
  deleteDraft: function deleteDraft(id) {
    return invoke(CHANNELS.DRAFT_DELETE, String(id || ''));
  },
  deleteDrafts: function deleteDrafts(ids) {
    return invoke(CHANNELS.DRAFT_DELETE_MANY, Array.isArray(ids) ? ids : []);
  },
  clearDrafts: function clearDrafts() {
    return invoke(CHANNELS.DRAFT_CLEAR);
  },
  reorderDrafts: function reorderDrafts(ids) {
    return invoke(CHANNELS.DRAFT_REORDER, Array.isArray(ids) ? ids : []);
  },
  createNote: function createNote(text) {
    return invoke(CHANNELS.DRAFT_CREATE_NOTE, String(text || ''));
  },
  importFile: function importFile(payload) {
    return invoke(CHANNELS.DRAFT_IMPORT_FILE, payload || {});
  },
  getPathForFile: function getPathForFile(file) {
    try {
      return webUtils.getPathForFile(file);
    } catch (error) {
      return '';
    }
  },
  getPreview: function getPreview(id) {
    return invoke(CHANNELS.DRAFT_PREVIEW, String(id || ''));
  },
  getFilePreview: function getFilePreview(id) {
    return invoke(CHANNELS.DRAFT_FILE_PREVIEW, String(id || ''));
  },
  openFile: function openFile(id) {
    return invoke(CHANNELS.DRAFT_OPEN_FILE, String(id || ''));
  },
  exportDraft: function exportDraft(id) {
    return invoke(CHANNELS.DRAFT_EXPORT, String(id || ''));
  },
  revealFile: function revealFile(id) {
    return invoke(CHANNELS.DRAFT_REVEAL_FILE, String(id || ''));
  },
  chooseFiles: function chooseFiles() {
    return invoke(CHANNELS.FILES_CHOOSE);
  },
  getSettings: function getSettings() {
    return invoke(CHANNELS.SETTINGS_GET);
  },
  updateSettings: function updateSettings(patch) {
    return invoke(CHANNELS.SETTINGS_UPDATE, patch || {});
  },
  resetSettings: function resetSettings() {
    return invoke(CHANNELS.SETTINGS_RESET);
  },
  getCacheInfo: function getCacheInfo() {
    return invoke(CHANNELS.CACHE_INFO);
  },
  clearCache: function clearCache() {
    return invoke(CHANNELS.CACHE_CLEAR);
  },
  openExternal: function openExternal(url) {
    return invoke(CHANNELS.APP_OPEN_EXTERNAL, String(url || ''));
  },
  openDataFolder: function openDataFolder() {
    return invoke(CHANNELS.APP_OPEN_DATA_FOLDER);
  },
  quitApp: function quitApp() {
    return invoke(CHANNELS.APP_QUIT);
  },
  onClipboardUpdate: function onClipboardUpdate(callback) {
    return subscribe(CHANNELS.CLIPBOARD_NEW_DRAFT, callback);
  },
  onWindowMode: function onWindowMode(callback) {
    return subscribe(CHANNELS.WINDOW_MODE, callback);
  },
  onDraftsInvalidate: function onDraftsInvalidate(callback) {
    return subscribe(CHANNELS.DRAFTS_INVALIDATE, callback);
  }
};

contextBridge.exposeInMainWorld('electronAPI', Object.freeze(api));
