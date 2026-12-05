'use strict';

(function bootstrapUiLayer() {
  var FC = window.FC = window.FC || {};
  var utils = FC.utils;
  var algo = FC.ContentAlgorithms;

  var FILTER_LABELS = {
    all: '全部',
    text: '文本',
    link: '链接',
    image: '图片',
    file: '文件',
    pinned: '置顶'
  };

  var EXT_GROUPS = {
    archive: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso', 'cab', 'tgz'],
    doc: ['doc', 'docx', 'rtf', 'odt', 'wps', 'pages'],
    sheet: ['xls', 'xlsx', 'csv', 'tsv', 'ods', 'numbers'],
    slide: ['ppt', 'pptx', 'key', 'odp'],
    pdf: ['pdf'],
    image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'heic', 'tiff', 'ico', 'avif'],
    audio: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'wma', 'aiff'],
    video: ['mp4', 'mov', 'mkv', 'avi', 'webm', 'flv', 'wmv', 'm4v'],
    code: ['js', 'ts', 'jsx', 'tsx', 'html', 'css', 'scss', 'json', 'xml', 'py', 'java', 'c', 'cpp', 'h', 'rs', 'go', 'sh', 'ps1', 'vue', 'sql'],
    text: ['txt', 'md', 'markdown', 'log', 'ini', 'conf', 'yml', 'yaml']
  };

  function extensionOf(name) {
    var match = String(name || '').match(/\.([a-z0-9]{1,8})$/i);
    return match ? match[1].toLowerCase() : '';
  }

  function toneOfExtension(ext) {
    var keys = Object.keys(EXT_GROUPS);
    var i;
    var j;
    for (i = 0; i < keys.length; i += 1) {
      for (j = 0; j < EXT_GROUPS[keys[i]].length; j += 1) {
        if (EXT_GROUPS[keys[i]][j] === ext) {
          return keys[i];
        }
      }
    }
    return 'generic';
  }

  function cardVisual(draft) {
    var ext = '';
    var tone;
    var thumb = '';
    if (!draft) {
      return { tone: 'generic', icon: 'generic', extLabel: '', thumb: '' };
    }
    if (draft.kind === 'image') {
      if (draft.image && draft.image.thumbUrl) {
        thumb = draft.image.thumbUrl;
      }
      return { tone: 'image', icon: 'image', extLabel: thumb ? '' : 'IMG', thumb: thumb };
    }
    if (draft.kind === 'color') {
      return { tone: 'color', icon: 'color', extLabel: '', thumb: '', swatch: String(draft.text || '') };
    }
    if (draft.kind === 'link') {
      return { tone: 'link', icon: 'link', extLabel: '', thumb: '' };
    }
    if (draft.kind === 'email') {
      return { tone: 'link', icon: 'mail', extLabel: '', thumb: '' };
    }
    if (draft.kind === 'path') {
      return { tone: 'archive', icon: 'folder', extLabel: '', thumb: '' };
    }
    if (draft.kind === 'code' || draft.kind === 'command') {
      ext = extensionOf(draft.fileName || (draft.file && draft.file.name));
      return { tone: 'code', icon: 'code', extLabel: ext ? ext.toUpperCase() : 'CODE', thumb: '' };
    }
    if (draft.kind === 'file') {
      ext = String((draft.file && draft.file.ext) || extensionOf(draft.title || '')).toLowerCase();
      tone = toneOfExtension(ext);
      return { tone: tone, icon: tone === 'archive' ? 'archive' : tone, extLabel: ext ? ext.toUpperCase() : 'FILE', thumb: '' };
    }
    ext = extensionOf(draft.fileName);
    if (ext) {
      tone = toneOfExtension(ext);
      return { tone: tone, icon: tone === 'archive' ? 'archive' : tone, extLabel: ext.toUpperCase(), thumb: '' };
    }
    return { tone: 'text', icon: 'text', extLabel: '', thumb: '' };
  }

  function draftDisplayName(draft) {
    var name;
    if (!draft) {
      return '中转内容';
    }
    if (draft.kind === 'file' && draft.file && draft.file.name) {
      return draft.file.name;
    }
    if (draft.fileName) {
      return draft.fileName;
    }
    if (draft.kind === 'image') {
      return draft.title || '图片';
    }
    if (draft.kind === 'color') {
      return String(draft.text || '颜色值');
    }
    if (draft.kind === 'link') {
      return utils.getDomain(draft.text) || draft.title || '链接';
    }
    name = String(draft.title || '').replace(/^\s+|\s+$/g, '');
    return name || (algo.kindLabel(draft.kind) || '中转内容');
  }

  function draftMetaBits(draft) {
    var bits = [];
    var file = draft.file || {};
    if (draft.kind === 'file' && draft.file) {
      bits.push((file.ext || 'FILE').toUpperCase());
      bits.push(utils.formatBytes(file.size));
    } else if (draft.kind === 'image' && draft.image) {
      bits.push(draft.image.width + '×' + draft.image.height);
      bits.push(utils.formatBytes(draft.image.bytes));
    } else if (draft.kind === 'path') {
      bits.push('本地路径');
    } else if (draft.kind === 'color') {
      bits.push('颜色');
    } else {
      bits.push(algo.kindLabel(draft.kind));
      if (draft.chars) {
        bits.push(draft.chars + ' 字');
      }
    }
    bits.push(utils.formatRelative(draft.createdAt));
    return bits;
  }

  function UiLayer(api) {
    var self = this;
    this.api = api;
    this.ready = false;
    this.pendingDrafts = [];
    this.highlightId = null;
    this.initialRender = true;
    this.emptyMode = 'empty';
    this.noteSaving = false;
    this.confirmResolve = null;
    this.confirmRestoreFocus = null;
    this.composerRestoreFocus = null;
    this.selectionMode = false;
    this.selectedIds = {};
    this.selectionBar = utils.byId('selection-bar');
    this.selectedCount = utils.byId('selected-count');
    this.takeAllButton = utils.byId('btn-take-all');
    this.multiselectButton = utils.byId('btn-multiselect');
    this.searchDebounce = utils.debounce(function runSearch() {
      self.dataLayer.setQuery(self.searchInput.value);
      if (self.selectionMode) {
        self.exitSelectionMode(false);
      }
      self.renderAll({ resetScroll: true });
    }, 120);

    this.ball = utils.byId('ball');
    this.panel = utils.byId('panel');
    this.cardGrid = utils.byId('card-grid');
    this.searchInput = utils.byId('search-input');
    this.searchClear = utils.byId('search-clear');
    this.emptyState = utils.byId('empty-state');
    this.emptyTitle = utils.byId('empty-title');
    this.emptyDesc = utils.byId('empty-desc');
    this.emptyButton = utils.byId('btn-empty-note');
    this.emptyFilesButton = utils.byId('btn-empty-files');
    this.draftCount = utils.byId('draft-count');
    this.syncLabel = utils.byId('sync-label');
    this.ballBadge = utils.byId('ball-badge');
    this.footStorage = utils.byId('foot-storage');
    this.noteInput = utils.byId('note-input');
    this.noteCount = utils.byId('note-count');
    this.composer = utils.byId('composer');
    this.confirmLayer = utils.byId('confirm-layer');

    this.dataLayer = new FC.DataLayer(api);
    this.contextMenu = new FC.ContextMenu();
    this.previewLayer = new FC.PreviewLayer({
      api: api,
      dataLayer: this.dataLayer,
      actions: {
        copy: function copyAction(draft) { self.copyDraft(draft); },
        exportDraft: function exportAction(draft) { self.exportDraft(draft); },
        openExternal: function openAction(url) { self.openExternal(url); },
        removeDraft: function removeAction(draft) { return self.removeDraft(draft); },
        togglePin: function pinAction(draft) { return self.togglePin(draft); },
        openFile: function openFileAction(draft) { self.openFile(draft); },
        revealFile: function revealAction(draft) { self.revealFile(draft); }
      }
    });
    this.settingsLayer = new FC.SettingsLayer({
      api: api,
      dataLayer: this.dataLayer,
      actions: {
        confirm: function confirmAction(options) { return self.confirm(options); },
        toast: function toastAction(message, type) { self.toast(message, type); },
        onOpen: function settingsOpened() { self.onSettingsOpened(); },
        onClose: function settingsClosed() { self.onSettingsClosed(); },
        onSettingsApplied: function settingsApplied(settings) { self.onSettingsApplied(settings); },
        onCacheInfo: function cacheInfo(info) { self.onCacheInfo(info); }
      }
    });
    this.algorithmLayer = new FC.AlgorithmLayer({
      dataLayer: this.dataLayer,
      previewLayer: this.previewLayer,
      contextMenu: this.contextMenu,
      actions: {
        copy: function copyAction(draft) { self.copyDraft(draft); },
        exportDraft: function exportAction(draft) { self.exportDraft(draft); },
        removeDraft: function removeAction(draft) { return self.removeDraft(draft); },
        togglePin: function pinAction(draft, forced) { return self.togglePin(draft, forced); },
        openExternal: function openAction(url) { self.openExternal(url); },
        toast: function toastAction(message, type) { self.toast(message, type); },
        getDragIds: function dragIds(draftId) { return self.resolveDragIds(draftId); },
        isSelectionMode: function selectionMode() { return self.selectionMode; },
        startNativeDrag: function startDrag(ids) { self.startNativeDrag(ids); },
        getFilePath: function getFilePath(file) { return self.api.getPathForFile(file); },
        revealFile: function revealAction(draft) { self.revealFile(draft); }
      }
    });
    this.dataLayer.subscribe(function onData(reason, detail) {
      self.handleDataEvent(reason, detail);
    });
    this.bind();
  }

  UiLayer.prototype.bind = function bind() {
    var self = this;

    utils.on(this.ball, 'click', function onBallClick() {
      self.api.expandWindow().catch(function failed(error) {
        self.showBootError(error && error.message ? error.message : '无法展开窗口');
      });
    });

    utils.on(utils.byId('btn-collapse'), 'click', function onCollapse() {
      self.api.collapseWindow();
    });

    utils.on(utils.byId('btn-settings'), 'click', function onSettings() {
      self.settingsLayer.open();
    });

    utils.on(this.searchInput, 'input', function onSearchInput() {
      self.searchClear.hidden = !self.searchInput.value;
      self.searchDebounce();
    });

    utils.on(this.searchClear, 'click', function onSearchClear() {
      self.clearSearch(true);
    });

    utils.on(utils.byId('filter-row'), 'click', function onFilterClick(event) {
      var chip = utils.closestByClass(event.target, 'filter-chip');
      if (!chip) {
        return;
      }
      self.setFilter(chip.getAttribute('data-filter'));
    });

    utils.on(utils.byId('btn-new-note'), 'click', function onNewNote() {
      self.openComposer();
    });

    utils.on(utils.byId('btn-add-files'), 'click', function onAddFiles() {
      self.addFiles();
    });

    utils.on(this.takeAllButton, 'click', function onTakeAll() {
      self.takeAll();
    });

    utils.on(this.multiselectButton, 'click', function onMultiselect() {
      self.toggleSelectionMode();
    });

    utils.on(utils.byId('btn-exit-select'), 'click', function onExitSelection() {
      self.exitSelectionMode(true);
    });

    utils.on(utils.byId('btn-select-all'), 'click', function onSelectAll() {
      self.selectAllVisible();
    });

    utils.on(utils.byId('btn-batch-copy'), 'click', function onBatchCopy() {
      self.copySelection();
    });

    utils.on(utils.byId('btn-batch-delete'), 'click', function onBatchDelete() {
      self.removeSelection();
    });

    utils.on(utils.byId('btn-batch-drag'), 'click', function onBatchDragClick() {
      self.toast('按住「拖出」，把所选内容拖到其他应用', 'success');
    });

    utils.on(this.emptyButton, 'click', function onEmptyAction() {
      if (self.emptyMode === 'filter') {
        self.clearSearch(true);
        self.setFilter('all');
        return;
      }
      self.openComposer();
    });

    utils.on(utils.byId('btn-empty-files'), 'click', function onEmptyFiles() {
      if (self.emptyMode === 'filter') {
        self.clearSearch(true);
        self.setFilter('all');
        return;
      }
      self.addFiles();
    });

    utils.on(this.cardGrid, 'click', function onCardClick(event) {
      var actionElement = utils.closestByClass(event.target, 'js-card-action');
      var card;
      var draft;
      if (actionElement) {
        event.preventDefault();
        event.stopPropagation();
        card = utils.closestByClass(actionElement, 'card');
        draft = card ? self.dataLayer.getDraft(card.getAttribute('data-id')) : null;
        if (!draft) {
          return;
        }
        if (actionElement.getAttribute('data-action') === 'copy') {
          self.copyDraft(draft);
        } else if (actionElement.getAttribute('data-action') === 'pin') {
          self.togglePin(draft);
        } else if (actionElement.getAttribute('data-action') === 'drag') {
          self.toast('按住拖出按钮，把内容拖到其他应用', 'success');
        }
        return;
      }
      card = utils.closestByClass(event.target, 'card');
      if (!card) {
        return;
      }
      draft = self.dataLayer.getDraft(card.getAttribute('data-id'));
      if (!draft) {
        return;
      }
      if (self.selectionMode) {
        self.toggleSelected(draft.id);
        return;
      }
      self.previewLayer.open(draft, card);
    });

    utils.on(this.cardGrid, 'keydown', function onCardKeydown(event) {
      var card;
      var draft;
      if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      }
      if (event.target !== event.currentTarget && event.target.closest && event.target.closest('button')) {
        return;
      }
      card = utils.closestByClass(event.target, 'card');
      if (!card) {
        return;
      }
      event.preventDefault();
      draft = self.dataLayer.getDraft(card.getAttribute('data-id'));
      if (!draft) {
        return;
      }
      if (self.selectionMode) {
        self.toggleSelected(draft.id);
      } else {
        self.previewLayer.open(draft, card);
      }
    });

    utils.on(this.panel, 'mousemove', utils.rafThrottle(function onPointerMove(event) {
      var card = utils.closestByClass(event.target, 'card');
      var panelRect = self.panel.getBoundingClientRect();
      var cardRect;
      utils.setCssVariable(self.panel, '--mx', (event.clientX - panelRect.left) + 'px');
      utils.setCssVariable(self.panel, '--my', (event.clientY - panelRect.top) + 'px');
      if (card) {
        cardRect = card.getBoundingClientRect();
        utils.setCssVariable(card, '--lx', (event.clientX - cardRect.left) + 'px');
        utils.setCssVariable(card, '--ly', (event.clientY - cardRect.top) + 'px');
      }
    }));

    utils.on(this.panel, 'mouseleave', function onPointerLeave() {
      utils.setCssVariable(self.panel, '--mx', '72%');
      utils.setCssVariable(self.panel, '--my', '3%');
    });

    utils.on(this.noteInput, 'input', function onNoteInput() {
      self.updateNoteCount();
    });

    utils.on(this.noteInput, 'keydown', function onNoteKeydown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        self.saveNote();
      }
    });

    utils.on(utils.byId('btn-close-composer'), 'click', function closeComposer() {
      self.closeComposer();
    });

    utils.on(utils.byId('btn-cancel-note'), 'click', function cancelComposer() {
      self.closeComposer();
    });

    utils.on(this.composer, 'click', function onComposerBackdrop(event) {
      if (event.target.getAttribute && event.target.getAttribute('data-close-composer') === 'true') {
        self.closeComposer();
      }
    });

    utils.on(utils.byId('btn-save-note'), 'click', function saveComposer() {
      self.saveNote();
    });

    utils.on(utils.byId('btn-confirm-cancel'), 'click', function cancelConfirm() {
      self.closeConfirm(false);
    });

    utils.on(utils.byId('btn-confirm-ok'), 'click', function acceptConfirm() {
      self.closeConfirm(true);
    });

    utils.on(this.confirmLayer, 'click', function onConfirmBackdrop(event) {
      if (event.target.getAttribute && event.target.getAttribute('data-close-confirm') === 'true') {
        self.closeConfirm(false);
      }
    });

    utils.on(document, 'keydown', function onGlobalKeydown(event) {
      self.handleGlobalKeydown(event);
    });

    utils.on(document, 'visibilitychange', function onVisibilityChange() {
      if (!document.hidden) {
        self.renderAll({ preserveScroll: true });
      }
    });
  };

  UiLayer.prototype.start = function start() {
    var self = this;
    if (!this.api) {
      this.showBootError('安全桥接未加载，无法启动 FileCart。');
      return;
    }
    this.subscribeIpc();
    this.api.bootstrap().then(function afterBootstrap(payload) {
      self.ready = true;
      self.applyBootstrap(payload);
      self.flushPendingDrafts();
      window.setInterval(function refreshLabels() {
        self.refreshRelativeTimes();
        self.updateSyncLabel();
      }, 60000);
    }).catch(function onBootError(error) {
      self.showBootError(error && error.message ? error.message : String(error));
    });
  };

  UiLayer.prototype.subscribeIpc = function subscribeIpc() {
    var self = this;
    this.api.onWindowMode(function onMode(mode) {
      self.setMode(mode);
    });
    this.api.onClipboardUpdate(function onClipboard(payload) {
      var draft = payload && payload.draft ? payload.draft : null;
      if (!draft) {
        return;
      }
      if (!self.ready) {
        self.pendingDrafts.push(draft);
        return;
      }
      self.handleClipboardDraft(draft);
    });
    this.api.onDraftsInvalidate(function onInvalidate(payload) {
      if (!payload || !Array.isArray(payload.drafts)) {
        return;
      }
      self.dataLayer.setDrafts(payload.drafts);
      self.renderAll({ preserveScroll: true });
    });
    this.api.onDragOutResult(function onDragResult(result) {
      if (result && result.ok === false) {
        self.toast(result.message || '拖出失败', 'error');
      }
    });
  };

  UiLayer.prototype.flushPendingDrafts = function flushPendingDrafts() {
    var self = this;
    var list = this.pendingDrafts.slice();
    this.pendingDrafts = [];
    if (!list.length) {
      return;
    }
    list.forEach(function add(draft) {
      self.dataLayer.addDraft(draft, { silent: true });
    });
    this.highlightId = list[0].id;
    this.renderAll();
  };

  UiLayer.prototype.applyBootstrap = function applyBootstrap(payload) {
    this.dataLayer.applyBootstrap(payload);
    this.settingsLayer.apply(payload.settings || {}, true);
    this.setMode(payload.mode || 'collapsed');
    this.initialRender = true;
    this.renderAll();
    this.initialRender = false;
    if (payload.meta) {
      this.updateFootStorage();
    }
  };

  UiLayer.prototype.handleClipboardDraft = function handleClipboardDraft(draft) {
    this.highlightId = draft.id;
    this.dataLayer.addDraft(draft);
    if (document.body.getAttribute('data-mode') === 'expanded' && !this.settingsLayer.isOpen()) {
      if (this.dataLayer.getFilter() === 'all' && !this.dataLayer.getQuery()) {
        var shell = utils.byId('scroll-shell');
        if (shell) {
          shell.scrollTop = 0;
        }
      }
    }
    this.flashBall();
  };

  UiLayer.prototype.handleDataEvent = function handleDataEvent(reason, detail) {
    if (reason === 'delete') {
      if (this.previewLayer.getActiveId() === (detail && detail.id)) {
        this.previewLayer.close();
      }
      this.renderAll({ preserveScroll: true });
      return;
    }
    if (reason === 'clear') {
      this.previewLayer.close();
      this.renderAll();
      return;
    }
    if (reason === 'add') {
      this.renderAll({ preserveScroll: reason !== 'add' });
      return;
    }
    if (reason === 'update' || reason === 'reorder' || reason === 'mutate' ||
        reason === 'settings' || reason === 'batch-delete') {
      if (reason === 'settings') {
        this.onSettingsApplied(this.dataLayer.getSettings());
      }
      this.renderAll({ preserveScroll: true });
      return;
    }
    if (reason === 'hydrate') {
      this.renderAll();
    }
  };

  UiLayer.prototype.setMode = function setMode(mode) {
    var normalized = mode === 'expanded' ? 'expanded' : 'collapsed';
    document.body.setAttribute('data-mode', normalized);
    this.ball.setAttribute('aria-expanded', normalized === 'expanded' ? 'true' : 'false');
    this.panel.setAttribute('aria-hidden', normalized === 'expanded' ? 'false' : 'true');
    if (normalized === 'collapsed') {
      if (this.selectionMode) {
        this.exitSelectionMode(false);
      }
      this.closeAllOverlays();
    }
    if (this.ready) {
      this.renderAll({ preserveScroll: true });
    }
  };

  UiLayer.prototype.closeAllOverlays = function closeAllOverlays() {
    this.previewLayer.close();
    if (this.contextMenu) {
      this.contextMenu.close(false);
    }
    this.closeComposer();
    this.closeConfirm(false);
    if (this.settingsLayer && this.settingsLayer.isOpen()) {
      this.settingsLayer.close();
    }
  };

  UiLayer.prototype.buildCard = function buildCard(draft, index) {
    var card = utils.make('article', 'card card--row' + (draft.pinned ? ' is-pinned' : ''));
    var selectMark = utils.make('span', 'card__select');
    var visual = cardVisual(draft);
    var tile = utils.make('span', 'card__tile tile--' + visual.tone);
    var displayName = draftDisplayName(draft);
    var info = utils.make('div', 'card__info');
    var nameNode = utils.make('div', 'card__name', displayName);
    var meta = utils.make('div', 'card__meta-line');
    var actions = utils.make('div', 'card__actions');
    var bits = draftMetaBits(draft);
    var img;
    var extBadge;
    var copyButton;
    var pinButton;
    var dragButton;
    var i;
    var textPart;

    card.setAttribute('role', 'listitem');
    card.setAttribute('data-id', draft.id);
    card.setAttribute('data-kind', draft.kind);
    card.setAttribute('tabindex', '0');
    card.setAttribute('draggable', 'true');
    card.setAttribute('aria-label', (draft.kindLabel || algo.kindLabel(draft.kind) || '中转内容') + '：' + displayName + '。按 Enter 预览，右键更多操作。');
    card._renderKey = this.getRenderKey(draft);
    if (this.selectionMode && this.selectedIds[draft.id]) {
      card.classList.add('is-selected');
    }

    selectMark.appendChild(utils.icon('check'));

    if (visual.thumb) {
      tile.classList.add('card__tile--thumb');
      img = utils.make('img');
      img.alt = '';
      img.draggable = false;
      img.loading = 'lazy';
      img.src = visual.thumb;
      img.addEventListener('error', function imageFailed() {
        tile.classList.remove('card__tile--thumb');
        utils.clear(tile);
        tile.appendChild(utils.icon('image'));
      });
      tile.appendChild(img);
    } else {
      if (visual.swatch) {
        tile.style.background = visual.swatch;
      }
      tile.appendChild(utils.icon(visual.icon));
      if (visual.extLabel) {
        extBadge = utils.make('span', 'tile__ext', visual.extLabel);
        tile.appendChild(extBadge);
      }
    }

    nameNode.setAttribute('title', displayName);
    info.appendChild(nameNode);

    if (draft.pinned) {
      meta.appendChild(utils.icon('pin'));
    }
    for (i = 0; i < bits.length; i += 1) {
      if (meta.childNodes.length) {
        meta.appendChild(utils.make('span', 'card__meta-dot'));
      }
      textPart = utils.make('span', 'card__meta-text' + (i === bits.length - 1 ? ' js-card-time' : ''), bits[i]);
      if (i === bits.length - 1) {
        textPart.setAttribute('data-ts', String(draft.createdAt));
      }
      meta.appendChild(textPart);
    }
    meta.setAttribute('title', bits.join(' · '));
    info.appendChild(meta);

    copyButton = utils.make('button', 'card-act js-card-action');
    copyButton.type = 'button';
    copyButton.setAttribute('data-action', 'copy');
    copyButton.setAttribute('aria-label', draft.kind === 'file' ? '复制文件路径' : '复制这条内容');
    copyButton.title = draft.kind === 'file' ? '复制路径' : '复制';
    copyButton.appendChild(utils.icon('copy'));
    pinButton = utils.make('button', 'card-act js-card-action');
    pinButton.type = 'button';
    pinButton.setAttribute('data-action', 'pin');
    pinButton.setAttribute('aria-label', draft.pinned ? '取消置顶' : '置顶');
    pinButton.title = draft.pinned ? '取消置顶' : '置顶';
    pinButton.appendChild(utils.icon('pin'));
    dragButton = utils.make('button', 'card-act card__dragout js-native-drag js-card-action');
    dragButton.type = 'button';
    dragButton.draggable = true;
    dragButton.setAttribute('data-action', 'drag');
    dragButton.setAttribute('data-draft-id', draft.id);
    dragButton.setAttribute('aria-label', '拖出到其他应用');
    dragButton.title = '按住拖出';
    dragButton.appendChild(utils.icon('grip'));
    actions.appendChild(copyButton);
    actions.appendChild(pinButton);
    actions.appendChild(dragButton);

    card.appendChild(selectMark);
    card.appendChild(tile);
    card.appendChild(info);
    card.appendChild(actions);

    if (this.initialRender) {
      card.style.animationDelay = Math.min(index * 22, 180) + 'ms';
    }
    if (this.highlightId === draft.id) {
      card.classList.add('is-new');
      card.style.animationDelay = '0ms';
      window.setTimeout(function clearNew() {
        card.classList.remove('is-new');
      }, 800);
    }
    return card;
  };


  UiLayer.prototype.getRenderKey = function getRenderKey(draft) {
    return [
      draft.id,
      draft.updatedAt,
      draft.pinned ? 1 : 0,
      draft.copyCount,
      draft.title
    ].join('|');
  };

  UiLayer.prototype.renderAll = function renderAll(options) {
    var opts = options || {};
    var self = this;
    var drafts = this.dataLayer.getVisibleDrafts();
    var counts = this.dataLayer.getCounts();
    var existing = {};
    var desired = [];
    var shell = utils.byId('scroll-shell');
    var previousScroll = shell ? shell.scrollTop : 0;
    var cursor;
    var i;
    var activePreviewId = this.previewLayer.getActiveId();

    if (!this.cardGrid) {
      return;
    }

    if (activePreviewId && !this.dataLayer.getDraft(activePreviewId)) {
      this.previewLayer.close();
    }

    Array.prototype.slice.call(this.cardGrid.children).forEach(function indexChild(child) {
      if (child.classList && child.classList.contains('card')) {
        existing[child.getAttribute('data-id')] = child;
      }
    });

    for (i = 0; i < drafts.length; i += 1) {
      var key = this.getRenderKey(drafts[i]);
      var node = existing[drafts[i].id];
      if (!node || node._renderKey !== key) {
        if (node && node.parentNode === this.cardGrid) {
          this.cardGrid.removeChild(node);
        }
        node = this.buildCard(drafts[i], i);
      } else {
        var timeNode = node.querySelector('.js-card-time');
        if (timeNode) {
          timeNode.textContent = utils.formatRelative(drafts[i].createdAt);
          timeNode.setAttribute('data-ts', String(drafts[i].createdAt));
        }
      }
      desired.push(node);
    }

    cursor = this.cardGrid.firstChild;
    desired.forEach(function place(node) {
      if (cursor === node) {
        cursor = cursor.nextSibling;
      } else {
        self.cardGrid.insertBefore(node, cursor);
      }
    });
    while (cursor) {
      var next = cursor.nextSibling;
      if (cursor.classList && cursor.classList.contains('card')) {
        self.cardGrid.removeChild(cursor);
      }
      cursor = next;
    }

    if (this.selectionMode) {
      var known = {};
      this.dataLayer.drafts.forEach(function knownId(draft) {
        known[draft.id] = true;
      });
      Object.keys(this.selectedIds).forEach(function prune(id) {
        if (!known[id]) {
          delete self.selectedIds[id];
        }
      });
    }

    this.updateEmptyState(drafts.length, counts.all);
    this.updateCounters(counts);
    this.updateBallBadge(counts.all);
    this.updateSyncLabel();
    this.updateFootStorage();
    this.updateFilterCounts(counts);
    this.updateSelectionUI();

    if (opts.resetScroll && shell) {
      shell.scrollTop = 0;
    } else if (opts.preserveScroll && shell) {
      shell.scrollTop = previousScroll;
    }
    this.highlightId = null;
  };

  UiLayer.prototype.updateEmptyState = function updateEmptyState(visibleCount, totalCount) {
    var hasQuery = !!this.dataLayer.getQuery();
    var filter = this.dataLayer.getFilter();
    var hasFilter = filter !== 'all';
    var show = visibleCount === 0;
    utils.show(this.emptyState, show);
    if (!show) {
      return;
    }
    if (totalCount === 0) {
      this.emptyMode = 'empty';
      this.emptyTitle.textContent = '把文件拖进来';
      utils.clear(this.emptyDesc);
      this.emptyDesc.appendChild(document.createTextNode('松手就收进中转站，'));
      this.emptyDesc.appendChild(document.createElement('br'));
      this.emptyDesc.appendChild(document.createTextNode('卡片只显示名称和图标。'));
      utils.show(this.emptyFilesButton, true);
      this.setEmptyButton('写条便签', 'edit');
      return;
    }
    this.emptyMode = 'filter';
    utils.show(this.emptyFilesButton, false);
    if (hasQuery) {
      this.emptyTitle.textContent = '没有找到匹配的中转内容';
      this.emptyDesc.textContent = '换一个关键词，或清除筛选后再看看。';
    } else if (hasFilter) {
      this.emptyTitle.textContent = '这个分类还没有内容';
      this.emptyDesc.textContent = FILTER_LABELS[filter] + ' 里还是空的，换个分类看看吧。';
    } else {
      this.emptyTitle.textContent = '暂时没有可见内容';
      this.emptyDesc.textContent = '清除筛选后再看看。';
    }
    this.setEmptyButton('清除搜索与筛选', 'x');
  };

  UiLayer.prototype.setEmptyButton = function setEmptyButton(label, iconName) {
    utils.clear(this.emptyButton);
    this.emptyButton.appendChild(utils.icon(iconName));
    this.emptyButton.appendChild(document.createTextNode(label));
  };

  UiLayer.prototype.updateCounters = function updateCounters(counts) {
    var filter = this.dataLayer.getFilter();
    var visible = this.dataLayer.getVisibleDrafts().length;
    var total = counts.all;
    var text = total + ' 项中转内容';
    if (filter !== 'all' || this.dataLayer.getQuery()) {
      text = visible + ' / ' + total + ' 项';
    }
    this.draftCount.textContent = text;
  };

  UiLayer.prototype.updateBallBadge = function updateBallBadge(total) {
    if (!this.ballBadge) {
      return;
    }
    if (total > 0 && document.body.getAttribute('data-mode') !== 'expanded') {
      this.ballBadge.hidden = false;
      this.ballBadge.textContent = utils.formatCount(total);
    } else {
      this.ballBadge.hidden = true;
    }
  };

  UiLayer.prototype.updateSyncLabel = function updateSyncLabel() {
    if (!this.syncLabel) {
      return;
    }
    this.syncLabel.textContent = utils.formatRelative(this.dataLayer.lastSyncAt) + '同步';
  };

  UiLayer.prototype.updateFootStorage = function updateFootStorage() {
    if (!this.footStorage) {
      return;
    }
    this.footStorage.textContent = '本地暂存 · ' + this.dataLayer.total() + ' 项';
  };

  UiLayer.prototype.updateFilterCounts = function updateFilterCounts(counts) {
    Array.prototype.slice.call(document.querySelectorAll('.filter-chip')).forEach(function update(chip) {
      var filter = chip.getAttribute('data-filter');
      var count = counts[filter] || 0;
      chip.setAttribute('data-count', String(count));
    });
  };

  UiLayer.prototype.refreshRelativeTimes = function refreshRelativeTimes() {
    Array.prototype.slice.call(document.querySelectorAll('.js-card-time')).forEach(function update(timeNode) {
      var ts = Number(timeNode.getAttribute('data-ts'));
      if (ts) {
        timeNode.textContent = utils.formatRelative(ts);
      }
    });
  };

  UiLayer.prototype.setFilter = function setFilter(filter) {
    if (!FILTER_LABELS[filter]) {
      filter = 'all';
    }
    if (this.selectionMode) {
      this.exitSelectionMode(false);
    }
    this.dataLayer.setFilter(filter);
    Array.prototype.slice.call(document.querySelectorAll('.filter-chip')).forEach(function mark(chip) {
      var active = chip.getAttribute('data-filter') === filter;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    this.renderAll({ resetScroll: true });
  };

  UiLayer.prototype.clearSearch = function clearSearch(focus) {
    if (this.selectionMode) {
      this.exitSelectionMode(false);
    }
    this.searchInput.value = '';
    this.searchClear.hidden = true;
    this.dataLayer.setQuery('');
    this.renderAll({ resetScroll: true });
    if (focus) {
      utils.focusWithoutScroll(this.searchInput);
    }
  };

  UiLayer.prototype.flashBall = function flashBall() {
    var self = this;
    if (!this.ball) {
      return;
    }
    this.ball.classList.remove('is-flashing');
    void this.ball.offsetWidth;
    this.ball.classList.add('is-flashing');
    window.setTimeout(function removeFlash() {
      self.ball.classList.remove('is-flashing');
    }, 900);
  };

  UiLayer.prototype.selectedList = function selectedList() {
    var self = this;
    var ids = Object.keys(this.selectedIds);
    return ids.map(function toRecord(id) {
      return self.dataLayer.getDraft(id);
    }).filter(function exists(record) {
      return !!record;
    });
  };

  UiLayer.prototype.toggleSelectionMode = function toggleSelectionMode() {
    if (this.selectionMode) {
      this.exitSelectionMode(true);
    } else {
      this.enterSelectionMode();
    }
  };

  UiLayer.prototype.enterSelectionMode = function enterSelectionMode() {
    if (!this.dataLayer.total()) {
      this.toast('中转站还是空的，先接住一点内容吧', 'error');
      return;
    }
    this.selectionMode = true;
    this.selectedIds = {};
    if (this.previewLayer.isOpen()) {
      this.previewLayer.close();
    }
    if (this.contextMenu.isOpen()) {
      this.contextMenu.close(false);
    }
    this.updateSelectionUI();
    this.toast('多选模式已开启，点选要带走的内容', 'success');
  };

  UiLayer.prototype.exitSelectionMode = function exitSelectionMode(showFocus) {
    if (!this.selectionMode) {
      return;
    }
    this.selectionMode = false;
    this.selectedIds = {};
    this.updateSelectionUI();
    if (showFocus) {
      utils.focusWithoutScroll(this.multiselectButton);
    }
  };

  UiLayer.prototype.toggleSelected = function toggleSelected(id) {
    if (!this.selectionMode) {
      return;
    }
    if (this.selectedIds[id]) {
      delete this.selectedIds[id];
    } else {
      this.selectedIds[id] = true;
    }
    this.updateSelectionUI();
  };

  UiLayer.prototype.selectAllVisible = function selectAllVisible() {
    var self = this;
    var visible = this.dataLayer.getVisibleDrafts();
    var allSelected = visible.length > 0 && visible.every(function selected(draft) {
      return !!self.selectedIds[draft.id];
    });
    if (allSelected) {
      this.selectedIds = {};
    } else {
      visible.forEach(function select(draft) {
        self.selectedIds[draft.id] = true;
      });
    }
    this.updateSelectionUI();
  };

  UiLayer.prototype.updateSelectionUI = function updateSelectionUI() {
    var self = this;
    var count = this.selectedList().length;
    var visible = this.dataLayer.getVisibleDrafts();
    var allSelected = visible.length > 0 && visible.every(function selected(draft) {
      return !!self.selectedIds[draft.id];
    });
    this.cardGrid.classList.toggle('is-selecting', this.selectionMode);
    this.panel.classList.toggle('is-select-mode', this.selectionMode);
    this.selectionBar.hidden = !this.selectionMode;
    this.multiselectButton.setAttribute('aria-pressed', this.selectionMode ? 'true' : 'false');
    if (this.selectedCount) {
      this.selectedCount.textContent = String(count);
    }
    utils.byId('btn-select-all').textContent = allSelected ? '取消全选' : '全选';
    utils.byId('btn-select-all').disabled = visible.length === 0;
    utils.byId('btn-batch-copy').disabled = count === 0;
    utils.byId('btn-batch-drag').disabled = count === 0;
    utils.byId('btn-batch-delete').disabled = count === 0;
    Array.prototype.slice.call(this.cardGrid.children).forEach(function mark(card) {
      if (!card.classList || !card.classList.contains('card')) {
        return;
      }
      card.classList.toggle('is-selected', !!self.selectedIds[card.getAttribute('data-id')]);
    });
    this.takeAllButton.disabled = this.dataLayer.total() === 0;
  };

  UiLayer.prototype.resolveDragIds = function resolveDragIds(draftId) {
    var self = this;
    var selected = Object.keys(this.selectedIds);
    if (draftId === '*all*') {
      return this.dataLayer.drafts.map(function all(draft) {
        return draft.id;
      });
    }
    if (draftId && this.selectionMode && this.selectedIds[draftId]) {
      return selected;
    }
    if (!draftId && this.selectionMode) {
      return selected;
    }
    if (draftId) {
      return [draftId];
    }
    return this.dataLayer.drafts.map(function all(draft) {
      return draft.id;
    });
  };

  UiLayer.prototype.startNativeDrag = function startNativeDrag(ids) {
    if (!ids || !ids.length) {
      this.toast('请先选择要拖出的内容', 'error');
      return;
    }
    this.dataLayer.startNativeDrag(ids);
  };

  UiLayer.prototype.copySelection = function copySelection() {
    var self = this;
    var records = this.selectedList();
    var ids = records.map(function onlyId(record) { return record.id; });
    if (!ids.length) {
      this.toast('请先选择要复制的内容', 'error');
      return;
    }
    this.dataLayer.copyDrafts(ids).then(function copied(result) {
      self.toast('已复制 ' + (result && result.count ? result.count : ids.length) + ' 项到剪贴板', 'success');
    }).catch(function copyFailed(error) {
      self.toast(error && error.message ? error.message : '批量复制失败', 'error');
    });
  };

  UiLayer.prototype.removeSelection = function removeSelection() {
    var self = this;
    var records = this.selectedList();
    var ids = records.map(function onlyId(record) { return record.id; });
    if (!ids.length) {
      this.toast('请先选择要移除的内容', 'error');
      return;
    }
    this.confirm({
      title: '移除所选 ' + ids.length + ' 项？',
      message: '被选中的内容会从本次中转站移出，图片缓存也会同步清理。',
      confirmLabel: '移除',
      danger: true
    }).then(function confirmed(ok) {
      if (!ok) {
        return;
      }
      return self.dataLayer.deleteDrafts(ids).then(function afterDelete() {
        self.exitSelectionMode(false);
        self.toast('已从本次中转站移除 ' + ids.length + ' 项', 'success');
      });
    }).catch(function deleteFailed(error) {
      self.toast(error && error.message ? error.message : '批量移除失败', 'error');
    });
  };

  UiLayer.prototype.takeAll = function takeAll() {
    var self = this;
    var ids = this.dataLayer.drafts.map(function idOf(draft) { return draft.id; });
    if (!ids.length) {
      this.toast('中转站还是空的', 'error');
      return;
    }
    this.dataLayer.copyDrafts(ids).then(function copied(result) {
      self.toast('已取出 ' + (result && result.count ? result.count : ids.length) + ' 项，可以直接粘贴', 'success');
    }).catch(function copyFailed(error) {
      self.toast(error && error.message ? error.message : '取出失败', 'error');
    });
  };

  UiLayer.prototype.addFiles = function addFiles() {
    var self = this;
    if (this.selectionMode) {
      this.exitSelectionMode(false);
    }
    this.dataLayer.chooseFiles().then(function added(result) {
      var count = result && result.drafts ? result.drafts.length : 0;
      if (count) {
        self.highlightId = result.drafts[0].id;
        self.renderAll({ resetScroll: true });
        self.toast('已收进中转站 ' + count + ' 个文件', 'success');
      } else {
        self.toast('没有添加文件', 'error');
      }
    }).catch(function chooseFailed(error) {
      self.toast(error && error.message ? error.message : '添加文件失败', 'error');
    });
  };

  UiLayer.prototype.revealFile = function revealFile(draft) {
    var self = this;
    this.dataLayer.revealFile(draft.id).catch(function revealFailed(error) {
      self.toast(error && error.message ? error.message : '无法定位文件', 'error');
    });
  };

  UiLayer.prototype.openFile = function openFile(draft) {
    var self = this;
    if (!draft || !draft.id) {
      return;
    }
    this.api.openFile(draft.id).then(function afterOpen(result) {
      if (result && result.opened === false) {
        self.toast('无法打开文件', 'error');
      }
    }).catch(function openFailed(error) {
      self.toast(error && error.message ? error.message : '无法打开文件', 'error');
    });
  };

  UiLayer.prototype.copyDraft = function copyDraft(draft) {
    var self = this;
    return this.dataLayer.copyDraft(draft.id).then(function afterCopy() {
      self.toast(draft.kind === 'file' ? '文件路径已复制' : '已复制到剪贴板', 'success');
    }).catch(function copyError(error) {
      self.toast(error && error.message ? error.message : '复制失败', 'error');
    });
  };

  UiLayer.prototype.togglePin = function togglePin(draft, forced) {
    var self = this;
    var current = this.dataLayer.getDraft(draft.id);
    if (!current) {
      return Promise.resolve(null);
    }
    if (typeof forced === 'boolean' && current.pinned === forced) {
      return Promise.resolve(current);
    }
    return this.dataLayer.togglePin(current.id).then(function afterPin(updated) {
      if (updated) {
        self.toast(updated.pinned ? '已置顶到最前' : '已取消置顶', 'success');
      }
      return updated;
    }).catch(function pinError(error) {
      self.toast(error && error.message ? error.message : '置顶失败', 'error');
      return null;
    });
  };

  UiLayer.prototype.removeDraft = function removeDraft(draft) {
    var self = this;
    return this.confirm({
      title: '从本次中转站移除？',
      message: draft.kind === 'image' ? '图片中转内容与预览缓存会一起移除，无法撤销。' : '移除后将无法从中转站继续取用这条内容。',
      confirmLabel: '移除',
      danger: true
    }).then(function confirmed(ok) {
      if (!ok) {
        return false;
      }
      return self.dataLayer.deleteDraft(draft.id).then(function afterDelete() {
        self.previewLayer.forgetPreview(draft.id);
        self.toast('已从中转站移除', 'success');
        return true;
      }).catch(function deleteError(error) {
        self.toast(error && error.message ? error.message : '移除失败', 'error');
        return false;
      });
    });
  };

  UiLayer.prototype.exportDraft = function exportDraft(draft) {
    var self = this;
    return this.dataLayer.exportDraft(draft.id).then(function afterExport(result) {
      if (result && result.canceled) {
        return;
      }
      self.toast('中转内容已导出到文件', 'success');
    }).catch(function exportError(error) {
      self.toast(error && error.message ? error.message : '导出失败', 'error');
    });
  };

  UiLayer.prototype.openExternal = function openExternal(url) {
    var self = this;
    if (!url) {
      this.toast('这条中转内容没有可打开的链接', 'error');
      return;
    }
    this.api.openExternal(url).catch(function openError(error) {
      self.toast(error && error.message ? error.message : '打开链接失败', 'error');
    });
  };

  UiLayer.prototype.openComposer = function openComposer(prefill) {
    if (document.body.getAttribute('data-mode') !== 'expanded') {
      return;
    }
    this.composerRestoreFocus = document.activeElement;
    this.noteInput.value = typeof prefill === 'string' ? prefill : '';
    this.updateNoteCount();
    this.composer.hidden = false;
    window.setTimeout(function focusInput() {
      utils.focusWithoutScroll(this.noteInput);
    }.bind(this), 60);
  };

  UiLayer.prototype.closeComposer = function closeComposer() {
    var restore = this.composerRestoreFocus;
    if (this.composer.hidden) {
      return;
    }
    this.composer.hidden = true;
    this.composerRestoreFocus = null;
    if (restore && restore.focus) {
      utils.focusWithoutScroll(restore);
    }
  };

  UiLayer.prototype.updateNoteCount = function updateNoteCount() {
    this.noteCount.textContent = this.noteInput.value.length + ' 字';
  };

  UiLayer.prototype.saveNote = function saveNote() {
    var self = this;
    var text = this.noteInput.value;
    var saveButton = utils.byId('btn-save-note');
    if (this.noteSaving) {
      return;
    }
    if (!text || !text.replace(/\s+|\s+$/g, '')) {
      this.toast('先写下一点内容吧', 'error');
      utils.focusWithoutScroll(this.noteInput);
      return;
    }
    this.noteSaving = true;
    saveButton.disabled = true;
    this.highlightId = null;
    this.dataLayer.createNote(text).then(function afterSave(draft) {
      self.noteSaving = false;
      saveButton.disabled = false;
      self.closeComposer();
      if (draft) {
        self.highlightId = draft.id;
        self.renderAll({ resetScroll: true });
      }
      self.toast('便签已放进中转站', 'success');
    }).catch(function saveError(error) {
      self.noteSaving = false;
      saveButton.disabled = false;
      self.toast(error && error.message ? error.message : '便签保存失败', 'error');
    });
  };

  UiLayer.prototype.confirm = function confirm(options) {
    var self = this;
    var opts = options || {};
    if (this.confirmResolve) {
      this.confirmResolve(false);
      this.confirmResolve = null;
    }
    this.confirmRestoreFocus = document.activeElement;
    utils.byId('confirm-title').textContent = opts.title || '确认操作';
    utils.byId('confirm-message').textContent = opts.message || '此操作无法撤销。';
    utils.byId('btn-confirm-ok').textContent = opts.confirmLabel || '确认';
    utils.byId('btn-confirm-ok').classList.toggle('primary-btn--danger', opts.danger !== false);
    var markIcon = this.confirmLayer.querySelector('.confirm-card__mark .sym');
    if (markIcon) {
      markIcon.className = 'sym ' + (opts.danger === false ? 'sym--spark' : 'sym--trash');
    }
    this.confirmLayer.hidden = false;
    utils.focusWithoutScroll(utils.byId('btn-confirm-cancel'));
    return new Promise(function executor(resolve) {
      self.confirmResolve = resolve;
    });
  };

  UiLayer.prototype.closeConfirm = function closeConfirm(result) {
    var resolve = this.confirmResolve;
    var restore = this.confirmRestoreFocus;
    this.confirmResolve = null;
    this.confirmRestoreFocus = null;
    if (!this.confirmLayer.hidden) {
      this.confirmLayer.hidden = true;
    }
    if (resolve) {
      resolve(!!result);
    }
    if (restore && restore.focus) {
      utils.focusWithoutScroll(restore);
    }
  };

  UiLayer.prototype.toast = function toast(message, type) {
    var region = utils.byId('toast-region');
    var toast;
    var iconName = type === 'error' ? 'x' : 'check';
    if (!region) {
      return;
    }
    toast = utils.make('div', 'toast' + (type === 'error' ? ' is-error' : ''));
    toast.appendChild(utils.icon(iconName));
    toast.appendChild(utils.make('span', '', String(message || '')));
    region.appendChild(toast);
    while (region.children.length > 3) {
      region.removeChild(region.firstChild);
    }
    window.setTimeout(function leave() {
      toast.classList.add('is-leaving');
      window.setTimeout(function remove() {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 230);
    }, 2100);
  };

  UiLayer.prototype.onSettingsOpened = function onSettingsOpened() {
    if (this.selectionMode) {
      this.exitSelectionMode(false);
    }
    this.contextMenu.close(false);
    this.previewLayer.close();
    this.closeComposer();
    this.clearSearch(false);
  };

  UiLayer.prototype.onSettingsClosed = function onSettingsClosed() {
    this.renderAll({ preserveScroll: true });
  };

  UiLayer.prototype.onSettingsApplied = function onSettingsApplied(settings) {
    if (!settings) {
      return;
    }
    var dot = utils.byId('live-dot');
    var label = utils.byId('listener-label');
    if (dot) {
      dot.classList.toggle('is-paused', !settings.captureEnabled);
    }
    if (label) {
      label.textContent = settings.captureEnabled ? '自动探测中' : '仅手动拖入';
    }
  };

  UiLayer.prototype.onCacheInfo = function onCacheInfo(info) {
    if (!info || !this.footStorage) {
      return;
    }
    this.footStorage.textContent = '本地 JSON · ' + utils.formatBytes((info.bytes || 0) + (info.dataBytes || 0));
  };

  UiLayer.prototype.handleGlobalKeydown = function handleGlobalKeydown(event) {
    if (event.defaultPrevented) {
      return;
    }
    if (event.key === 'Escape') {
      if (this.contextMenu.isOpen()) {
        return;
      }
      if (!this.confirmLayer.hidden) {
        event.preventDefault();
        this.closeConfirm(false);
        return;
      }
      if (!this.composer.hidden) {
        event.preventDefault();
        this.closeComposer();
        return;
      }
      if (this.previewLayer.isOpen()) {
        event.preventDefault();
        this.previewLayer.close();
        return;
      }
      if (this.settingsLayer.isOpen()) {
        event.preventDefault();
        this.settingsLayer.close();
        return;
      }
      if (this.selectionMode) {
        event.preventDefault();
        this.exitSelectionMode(true);
        return;
      }
      if (document.body.getAttribute('data-mode') === 'expanded') {
        event.preventDefault();
        this.api.collapseWindow();
      } else {
        this.api.hideWindow();
      }
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && this.selectionMode && !utils.isEditableTarget(event.target)) {
      event.preventDefault();
      this.selectAllVisible();
      return;
    }

    if ((event.ctrlKey || event.metaKey) && (event.key === 'f' || event.key === 'k')) {
      event.preventDefault();
      if (this.settingsLayer.isOpen()) {
        this.settingsLayer.close();
      }
      if (document.body.getAttribute('data-mode') !== 'expanded') {
        this.api.expandWindow().then(function focusSoon() {
          window.setTimeout(function focusSearch() {
            utils.focusWithoutScroll(this.searchInput);
            this.searchInput.select();
          }.bind(this), 260);
        }.bind(this));
      } else {
        utils.focusWithoutScroll(this.searchInput);
        this.searchInput.select();
      }
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key === 'n' && document.body.getAttribute('data-mode') === 'expanded') {
      if (!utils.isEditableTarget(event.target)) {
        event.preventDefault();
        this.openComposer();
      }
    }
  };

  UiLayer.prototype.showBootError = function showBootError(message) {
    var error = utils.byId('boot-error');
    var errorMessage = utils.byId('boot-error-message');
    if (errorMessage) {
      errorMessage.textContent = String(message || '未知错误');
    }
    if (error) {
      error.hidden = false;
    }
    if (this.api && this.api.expandWindow) {
      this.api.expandWindow().catch(function ignore() {});
    }
  };

  FC.UiLayer = UiLayer;
}());
