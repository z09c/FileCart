'use strict';

(function bootstrapAlgorithmLayer() {
  var FC = window.FC = window.FC || {};
  var utils = FC.utils;
  var algo = FC.ContentAlgorithms;

  var MAX_FILES = 20;
  var MAX_TEXT_BYTES = 3 * 1024 * 1024;
  var MAX_IMAGE_BYTES = 16 * 1024 * 1024;

  function AlgorithmLayer(options) {
    var opts = options || {};
    this.dataLayer = opts.dataLayer;
    this.previewLayer = opts.previewLayer;
    this.contextMenu = opts.contextMenu;
    this.actions = opts.actions || {};
    this.cardGrid = utils.byId('card-grid');
    this.scrollShell = utils.byId('scroll-shell');
    this.panel = utils.byId('panel');
    this.dropDock = utils.byId('internal-drop-dock');
    this.fileOverlay = utils.byId('file-drop-overlay');
    this.draggingId = null;
    this.dropTarget = null;
    this.dropIndicatorCard = null;
    this.externalDepth = 0;
    this.externalTimer = null;
    this.bind();
  }

  AlgorithmLayer.prototype.bind = function bind() {
    var self = this;

    utils.on(this.cardGrid, 'dragstart', function onDragStart(event) {
      self.handleDragStart(event);
    });

    utils.on(document, 'dragstart', function onNativeDragStart(event) {
      var handle = utils.closestByClass(event.target, 'js-native-drag');
      var ids;
      if (!handle || self.cardGrid.contains(handle)) {
        return;
      }
      event.preventDefault();
      ids = self.actions.getDragIds ?
        self.actions.getDragIds(handle.getAttribute('data-drag-all') === 'true' ? '*all*' : '') : [];
      if (ids && ids.length && self.actions.startNativeDrag) {
        self.actions.startNativeDrag(ids);
      }
    });

    utils.on(this.cardGrid, 'dragend', function onDragEnd() {
      self.endInternalDrag();
    });

    utils.on(this.cardGrid, 'dragover', function onDragOver(event) {
      var card;
      var rect;
      var position;
      var scrollRect;
      if (!self.draggingId) {
        return;
      }
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move';
      }
      scrollRect = self.scrollShell.getBoundingClientRect();
      if (event.clientY < scrollRect.top + 44) {
        self.scrollShell.scrollTop -= 12;
      } else if (event.clientY > scrollRect.bottom - 44) {
        self.scrollShell.scrollTop += 12;
      }
      card = utils.closestByClass(event.target, 'card');
      if (card) {
        if (card.getAttribute('data-id') === self.draggingId) {
          self.clearDropIndicator();
          return;
        }
        rect = card.getBoundingClientRect();
        position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
        self.setDropIndicator(card, position);
      } else {
        self.clearDropIndicator();
      }
    });

    utils.on(this.cardGrid, 'dragleave', function onGridDragLeave(event) {
      var related = event.relatedTarget;
      if (related && self.cardGrid.contains(related)) {
        return;
      }
      self.clearDropIndicator();
    });

    utils.on(this.cardGrid, 'drop', function onDrop(event) {
      var card;
      var position;
      if (!self.draggingId) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      card = utils.closestByClass(event.target, 'card');
      if (!card || card.getAttribute('data-id') === self.draggingId) {
        self.endInternalDrag();
        return;
      }
      position = self.dropTarget ? self.dropTarget.position : 'before';
      self.reorderTo(card.getAttribute('data-id'), position);
      self.endInternalDrag();
    });

    utils.on(this.dropDock, 'dragover', function onDockDragOver(event) {
      var target = utils.closestByClass(event.target, 'drop-target');
      if (!self.draggingId || !target) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      self.markDockTarget(target);
    });

    utils.on(this.dropDock, 'dragleave', function onDockDragLeave(event) {
      var target = utils.closestByClass(event.target, 'drop-target');
      if (target && event.relatedTarget && target.contains(event.relatedTarget)) {
        return;
      }
      self.clearDockTargets();
    });

    utils.on(this.dropDock, 'drop', function onDockDrop(event) {
      var target = utils.closestByClass(event.target, 'drop-target');
      var draft;
      if (!self.draggingId || !target) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      draft = self.dataLayer.getDraft(self.draggingId);
      if (!draft) {
        self.endInternalDrag();
        return;
      }
      if (target.getAttribute('data-drop-action') === 'pin') {
        if (self.actions.togglePin) {
          self.actions.togglePin(draft, true);
        }
      } else if (target.getAttribute('data-drop-action') === 'delete') {
        if (self.actions.removeDraft) {
          self.actions.removeDraft(draft);
        }
      }
      self.endInternalDrag();
    });

    utils.on(this.cardGrid, 'contextmenu', function onContextMenu(event) {
      var card = utils.closestByClass(event.target, 'card');
      var draft;
      if (!card) {
        return;
      }
      event.preventDefault();
      draft = self.dataLayer.getDraft(card.getAttribute('data-id'));
      if (draft) {
        self.openCardMenu(draft, event.clientX, event.clientY, card);
      }
    });

    utils.on(this.cardGrid, 'keydown', function onCardKeydown(event) {
      var card = utils.closestByClass(event.target, 'card');
      var draft;
      if (!card) {
        return;
      }
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        event.preventDefault();
        draft = self.dataLayer.getDraft(card.getAttribute('data-id'));
        if (draft) {
          var rect = card.getBoundingClientRect();
          self.openCardMenu(draft, rect.left + 24, rect.top + 28, card);
        }
      } else if (event.key === 'Delete' && !utils.isEditableTarget(event.target)) {
        draft = self.dataLayer.getDraft(card.getAttribute('data-id'));
        if (draft && self.actions.removeDraft) {
          event.preventDefault();
          self.actions.removeDraft(draft);
        }
      }
    });

    this.bindExternalDrop();
  };

  AlgorithmLayer.prototype.bindExternalDrop = function bindExternalDrop() {
    var self = this;

    utils.on(this.panel, 'dragenter', function onExternalEnter(event) {
      if (!self.hasFiles(event)) {
        return;
      }
      event.preventDefault();
      self.externalDepth += 1;
      if (self.externalTimer) {
        clearTimeout(self.externalTimer);
        self.externalTimer = null;
      }
      if (self.fileOverlay.hidden) {
        self.fileOverlay.hidden = false;
      }
    });

    utils.on(this.panel, 'dragover', function onExternalOver(event) {
      if (self.hasFiles(event)) {
        event.preventDefault();
        if (event.dataTransfer) {
          event.dataTransfer.dropEffect = 'copy';
        }
        if (self.fileOverlay.hidden) {
          self.fileOverlay.hidden = false;
        }
      }
    });

    utils.on(this.panel, 'dragleave', function onExternalLeave(event) {
      if (!self.hasFiles(event) && !self.fileOverlay.hidden) {
        return;
      }
      self.externalDepth = Math.max(0, self.externalDepth - 1);
      self.externalTimer = setTimeout(function hideOverlay() {
        self.externalTimer = null;
        self.externalDepth = 0;
        self.fileOverlay.hidden = true;
      }, 130);
    });

    utils.on(this.panel, 'drop', function onExternalDrop(event) {
      var files;
      var text;
      if (self.draggingId) {
        return;
      }
      if (self.hasFiles(event)) {
        event.preventDefault();
        event.stopPropagation();
        files = Array.prototype.slice.call(event.dataTransfer.files || []);
        self.externalDepth = 0;
        if (self.externalTimer) {
          clearTimeout(self.externalTimer);
          self.externalTimer = null;
        }
        self.fileOverlay.hidden = true;
        self.importDroppedFiles(files);
        return;
      }
      text = event.dataTransfer ? event.dataTransfer.getData('text/plain') : '';
      if (text && text.replace(/\s+|\s+$/g, '')) {
        event.preventDefault();
        self.dataLayer.createNote(text).then(function afterNote() {
          if (self.actions.toast) {
            self.actions.toast('已从拖入内容创建便签', 'success');
          }
        }).catch(function noteError(error) {
          if (self.actions.toast) {
            self.actions.toast(error && error.message ? error.message : '拖入失败', 'error');
          }
        });
      }
    });
  };

  AlgorithmLayer.prototype.hasFiles = function hasFiles(event) {
    var types;
    var i;
    if (!event.dataTransfer) {
      return false;
    }
    types = event.dataTransfer.types;
    if (!types) {
      return false;
    }
    for (i = 0; i < types.length; i += 1) {
      if (types[i] === 'Files') {
        return true;
      }
    }
    return false;
  };

  AlgorithmLayer.prototype.handleDragStart = function handleDragStart(event) {
    var nativeHandle = utils.closestByClass(event.target, 'js-native-drag');
    var card;
    var id;
    var ids;
    if (nativeHandle) {
      event.preventDefault();
      ids = this.actions.getDragIds ?
        this.actions.getDragIds(nativeHandle.getAttribute('data-draft-id') || '') : [];
      if (ids && ids.length && this.actions.startNativeDrag) {
        this.actions.startNativeDrag(ids);
      }
      return;
    }
    if (this.actions.isSelectionMode && this.actions.isSelectionMode()) {
      event.preventDefault();
      return;
    }
    card = utils.closestByClass(event.target, 'card');
    if (!card) {
      return;
    }
    id = card.getAttribute('data-id');
    if (!id) {
      event.preventDefault();
      return;
    }
    this.draggingId = id;
    this.dropTarget = null;
    this.clearDockTargets();
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', id);
      event.dataTransfer.setData('application/x-filecart-draft', id);
      try {
        event.dataTransfer.setDragImage(card, 28, 28);
      } catch (error) {
        // Native drag image is a best-effort visual.
      }
    }
    card.classList.add('is-dragging');
    if (this.dropDock) {
      this.dropDock.hidden = false;
    }
  };

  AlgorithmLayer.prototype.setDropIndicator = function setDropIndicator(card, position) {
    if (this.dropIndicatorCard === card && this.dropTarget && this.dropTarget.position === position) {
      return;
    }
    this.clearDropIndicator();
    card.classList.add(position === 'before' ? 'drop-before' : 'drop-after');
    this.dropIndicatorCard = card;
    this.dropTarget = {
      id: card.getAttribute('data-id'),
      position: position
    };
  };

  AlgorithmLayer.prototype.clearDropIndicator = function clearDropIndicator() {
    if (this.dropIndicatorCard) {
      this.dropIndicatorCard.classList.remove('drop-before', 'drop-after');
      this.dropIndicatorCard = null;
    }
    this.dropTarget = null;
  };

  AlgorithmLayer.prototype.markDockTarget = function markDockTarget(target) {
    var self = this;
    Array.prototype.slice.call(this.dropDock.querySelectorAll('.drop-target')).forEach(function toggle(item) {
      item.classList.toggle('is-over', item === target);
    });
    if (target) {
      this.clearDropIndicator();
    }
    if (self.dragIndicatorTimer) {
      clearTimeout(self.dragIndicatorTimer);
    }
  };

  AlgorithmLayer.prototype.clearDockTargets = function clearDockTargets() {
    if (!this.dropDock) {
      return;
    }
    Array.prototype.slice.call(this.dropDock.querySelectorAll('.drop-target')).forEach(function clear(item) {
      item.classList.remove('is-over');
    });
  };

  AlgorithmLayer.prototype.endInternalDrag = function endInternalDrag() {
    var dragging = this.cardGrid.querySelector('.card.is-dragging');
    if (dragging) {
      dragging.classList.remove('is-dragging');
    }
    this.clearDropIndicator();
    this.clearDockTargets();
    if (this.dropDock) {
      this.dropDock.hidden = true;
    }
    this.draggingId = null;
  };

  AlgorithmLayer.prototype.reorderTo = function reorderTo(targetId, position) {
    var ids = this.dataLayer.getVisibleDrafts().map(function idOf(draft) {
      return draft.id;
    });
    var dragIndex = ids.indexOf(this.draggingId);
    var targetIndex;
    if (dragIndex === -1) {
      return;
    }
    ids.splice(dragIndex, 1);
    targetIndex = ids.indexOf(targetId);
    if (targetIndex === -1) {
      return;
    }
    if (position === 'after') {
      targetIndex += 1;
    }
    ids.splice(targetIndex, 0, this.draggingId);
    this.dataLayer.applyReorder(ids);
  };

  AlgorithmLayer.prototype.openCardMenu = function openCardMenu(draft, x, y, opener) {
    var items = [
      { action: 'preview', label: '预览详情', icon: 'search', shortcut: '↗' },
      { action: 'copy', label: draft.kind === 'file' ? '复制文件路径' : '复制内容', icon: 'copy', shortcut: 'C' }
    ];
    if (draft.kind === 'link') {
      items.push({ action: 'open', label: '在浏览器中打开', icon: 'external' });
    }
    if (draft.kind === 'email') {
      items.push({ action: 'open', label: '写一封邮件', icon: 'mail' });
    }
    if (draft.kind === 'file' || draft.sourcePath) {
      items.push({ action: 'reveal', label: '在文件夹中显示', icon: 'folder' });
    }
    items.push({ separator: true });
    items.push({
      action: 'pin',
      label: draft.pinned ? '取消置顶' : '置顶内容',
      icon: 'pin',
      shortcut: 'P'
    });
    items.push({ action: 'export', label: '导出到文件…', icon: 'download' });
    items.push({ separator: true });
    items.push({ action: 'delete', label: '移出中转站', icon: 'trash', danger: true, shortcut: 'Del' });
    this.contextMenu.open(items, x, y, opener, this.handleMenuAction.bind(this, draft));
  };

  AlgorithmLayer.prototype.handleMenuAction = function handleMenuAction(draft, action) {
    var self = this;
    if (action === 'preview') {
      this.previewLayer.open(draft, this.contextMenu.lastOpener);
      return;
    }
    if (action === 'copy' && this.actions.copy) {
      this.actions.copy(draft);
      return;
    }
    if (action === 'open' && this.actions.openExternal) {
      if (draft.kind === 'email') {
        this.actions.openExternal('mailto:' + draft.text);
      } else {
        this.actions.openExternal(algo.urlOf(draft.text));
      }
      return;
    }
    if (action === 'pin' && this.actions.togglePin) {
      this.actions.togglePin(draft);
      return;
    }
    if (action === 'export' && this.actions.exportDraft) {
      this.actions.exportDraft(draft);
      return;
    }
    if (action === 'reveal' && this.actions.revealFile) {
      this.actions.revealFile(draft);
      return;
    }
    if (action === 'delete' && this.actions.removeDraft) {
      this.actions.removeDraft(draft);
    }
  };

  AlgorithmLayer.prototype.importDroppedFiles = function importDroppedFiles(files) {
    var self = this;
    var list = files.slice(0, MAX_FILES);
    var imported = 0;
    var skipped = 0;

    if (files.length > MAX_FILES) {
      skipped += files.length - MAX_FILES;
    }

    function finish() {
      if (self.actions.toast) {
        if (imported && skipped) {
          self.actions.toast('已接住 ' + imported + ' 个文件，另有 ' + skipped + ' 个被跳过', 'success');
        } else if (imported) {
          self.actions.toast('已接住 ' + imported + ' 个文件', 'success');
        } else {
          self.actions.toast('没有可接住的文件', 'error');
        }
      }
    }

    function importNext(index) {
      var file;
      var mime;
      var filePath = '';
      if (index >= list.length) {
        finish();
        return;
      }
      file = list[index];
      mime = file.type || '';
      try {
        if (self.actions.getFilePath) {
          filePath = self.actions.getFilePath(file) || '';
        }
      } catch (error) {
        filePath = '';
      }
      if (filePath) {
        self.dataLayer.importFile({
          kind: 'file',
          path: filePath,
          name: file.name,
          mime: mime
        }).then(function success() {
          imported += 1;
          importNext(index + 1);
        }).catch(function failure() {
          skipped += 1;
          importNext(index + 1);
        });
        return;
      }
      if (mime.indexOf('image/') === 0 && file.size <= MAX_IMAGE_BYTES && /^image\/(png|jpe?g|webp|gif|bmp)$/i.test(mime)) {
        self.readFileDataUrl(file, function afterRead(dataUrl) {
          self.dataLayer.importFile({
            kind: 'image',
            name: file.name,
            mime: mime,
            dataUrl: dataUrl
          }).then(function success() {
            imported += 1;
            importNext(index + 1);
          }).catch(function failure() {
            skipped += 1;
            importNext(index + 1);
          });
        }, function onReadError() {
          skipped += 1;
          importNext(index + 1);
        });
        return;
      }
      if (algo.isTextFileName(file.name, mime) && file.size <= MAX_TEXT_BYTES) {
        self.readFileText(file, function afterText(text) {
          self.dataLayer.importFile({
            kind: 'text',
            name: file.name,
            mime: mime,
            text: text
          }).then(function success() {
            imported += 1;
            importNext(index + 1);
          }).catch(function failure() {
            skipped += 1;
            importNext(index + 1);
          });
        }, function onReadError() {
          skipped += 1;
          importNext(index + 1);
        });
        return;
      }
      skipped += 1;
      importNext(index + 1);
    }

    importNext(0);
  };

  AlgorithmLayer.prototype.readFileDataUrl = function readFileDataUrl(file, done, failed) {
    var reader = new FileReader();
    reader.onload = function onLoad() {
      done(String(reader.result || ''));
    };
    reader.onerror = function onError() {
      failed();
    };
    reader.readAsDataURL(file);
  };

  AlgorithmLayer.prototype.readFileText = function readFileText(file, done, failed) {
    var reader = new FileReader();
    reader.onload = function onLoad() {
      done(String(reader.result || ''));
    };
    reader.onerror = function onError() {
      failed();
    };
    reader.readAsText(file, 'utf-8');
  };

  FC.AlgorithmLayer = AlgorithmLayer;
}());
