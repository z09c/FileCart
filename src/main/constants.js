'use strict';

var WINDOW = {
  COLLAPSED_WIDTH: 104,
  COLLAPSED_HEIGHT: 104,
  EXPANDED_WIDTH: 300,
  EXPANDED_HEIGHT: 704,
  SCREEN_MARGIN: 22,
  COLLAPSE_DELAY: 170
};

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

var LIMITS = {
  TITLE: 120,
  NOTE_TEXT: 200000,
  IMPORT_TEXT_BYTES: 3 * 1024 * 1024,
  IMPORT_IMAGE_BYTES: 16 * 1024 * 1024,
  MAX_IMPORT_FILES: 20,
  MAX_DRAG_ITEMS: 50,
  DRAFTS_MIN: 20,
  DRAFTS_MAX: 1000
};

var SAFE_EXTERNAL_PROTOCOLS = ['http:', 'https:', 'mailto:'];

module.exports = {
  WINDOW: WINDOW,
  CHANNELS: CHANNELS,
  LIMITS: LIMITS,
  SAFE_EXTERNAL_PROTOCOLS: SAFE_EXTERNAL_PROTOCOLS
};
