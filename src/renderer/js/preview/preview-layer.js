'use strict';

(function bootstrapPreviewLayer() {
  var FC = window.FC = window.FC || {};
  var utils = FC.utils;
  var algo = FC.ContentAlgorithms;

  var PREVIEW_CACHE_LIMIT = 8;

  var ALLOWED_TAGS = {
    p: 1, div: 1, span: 1, strong: 1, b: 1, em: 1, i: 1, u: 1, s: 1,
    h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1,
    ul: 1, ol: 1, li: 1, table: 1, thead: 1, tbody: 1, tfoot: 1,
    tr: 1, td: 1, th: 1, img: 1, br: 1, hr: 1, blockquote: 1,
    pre: 1, code: 1, a: 1, figure: 1, figcaption: 1, sup: 1, sub: 1
  };

  var BLOCKED_TAGS = {
    script: 1, style: 1, iframe: 1, object: 1, embed: 1, link: 1,
    meta: 1, form: 1, input: 1, button: 1, textarea: 1, select: 1,
    video: 1, audio: 1, svg: 1, canvas: 1, math: 1, base: 1
  };

  function sanitizeDocHtml(html) {
    var parsed = new DOMParser().parseFromString(String(html || ''), 'text/html');

    function clean(node) {
      var children = Array.prototype.slice.call(node.childNodes);
      children.forEach(function cleanChild(child) {
        var tag;
        var attributes;
        if (child.nodeType === 3) {
          return;
        }
        if (child.nodeType !== 1) {
          node.removeChild(child);
          return;
        }
        tag = child.tagName.toLowerCase();
        if (BLOCKED_TAGS[tag]) {
          node.removeChild(child);
          return;
        }
        if (!ALLOWED_TAGS[tag]) {
          while (child.firstChild) {
            node.insertBefore(child.firstChild, child);
          }
          node.removeChild(child);
          clean(node);
          return;
        }
        attributes = Array.prototype.slice.call(child.attributes);
        attributes.forEach(function stripAttribute(attribute) {
          var name = attribute.name.toLowerCase();
          var value = attribute.value;
          if (tag === 'img' && name === 'src') {
            if (!/^data:image\//i.test(value)) {
              child.removeAttribute(attribute.name);
            }
            return;
          }
          if (tag === 'img' && name === 'alt') {
            return;
          }
          if ((tag === 'td' || tag === 'th') && (name === 'colspan' || name === 'rowspan')) {
            if (/^\d{1,2}$/.test(value)) {
              return;
            }
          }
          child.removeAttribute(attribute.name);
        });
        clean(child);
      });
    }

    clean(parsed.body);
    return parsed.body.innerHTML;
  }

  function buildPdfView(payload) {
    var wrap = utils.make('div', 'doc-pages');
    (payload.pages || []).forEach(function addPage(page) {
      var figure = utils.make('figure', 'doc-page');
      var image = utils.make('img');
      var caption = utils.make('figcaption', '', '第 ' + page.index + ' 页');
      image.src = page.dataUrl;
      image.alt = '第 ' + page.index + ' 页';
      image.loading = 'lazy';
      image.draggable = false;
      figure.appendChild(image);
      figure.appendChild(caption);
      wrap.appendChild(figure);
    });
    return wrap;
  }

  function buildSheetTable(sheet) {
    var table = utils.make('table', 'sheet-table');
    var rows = sheet.rows || [];
    var colCount = 0;
    var thead;
    var tbody;
    var tr;
    var th;
    var td;
    var i;
    var j;
    var row;
    rows.forEach(function countColumns(item) {
      colCount = Math.max(colCount, item.length);
    });
    if (!colCount) {
      return utils.make('div', 'sheet-empty', '空工作表');
    }
    thead = utils.make('thead');
    tr = utils.make('tr');
    th = utils.make('th', 'sheet-rowno', '#');
    tr.appendChild(th);
    for (j = 0; j < colCount; j += 1) {
      th = utils.make('th', '', rows[0] && rows[0][j] != null && rows[0][j] !== '' ? String(rows[0][j]) : '');
      th.title = th.textContent;
      tr.appendChild(th);
    }
    thead.appendChild(tr);
    tbody = utils.make('tbody');
    for (i = 1; i < rows.length; i += 1) {
      row = rows[i];
      tr = utils.make('tr');
      th = utils.make('th', 'sheet-rowno', String(i + 1));
      tr.appendChild(th);
      for (j = 0; j < colCount; j += 1) {
        td = utils.make('td', '', row[j] != null ? String(row[j]) : '');
        td.title = td.textContent;
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    if (!tbody.childNodes.length) {
      tr = utils.make('tr');
      td = utils.make('td', 'sheet-empty', '无数据');
      td.colSpan = colCount + 1;
      tr.appendChild(td);
      tbody.appendChild(tr);
    }
    table.appendChild(thead);
    table.appendChild(tbody);
    return table;
  }

  function buildSheetView(payload) {
    var sheets = payload.sheets || [];
    var wrap = utils.make('div', 'sheet-view');
    var tabs = utils.make('div', 'sheet-tabs');
    var pane = utils.make('div', 'sheet-table-wrap');
    var buttons = [];

    function activate(index) {
      var sheet = sheets[index];
      buttons.forEach(function mark(button, buttonIndex) {
        button.classList.toggle('is-active', buttonIndex === index);
      });
      utils.clear(pane);
      if (!sheet) {
        return;
      }
      pane.appendChild(buildSheetTable(sheet));
      if (sheet.truncated) {
        pane.appendChild(utils.make('div', 'sheet-more', '仅显示部分行列'));
      }
    }

    sheets.forEach(function addTab(sheet, index) {
      var button = utils.make('button', 'sheet-tab', sheet.name || ('Sheet' + (index + 1)));
      button.type = 'button';
      button.addEventListener('click', function onTab() {
        activate(index);
      });
      buttons.push(button);
      tabs.appendChild(button);
    });
    wrap.appendChild(tabs);
    wrap.appendChild(pane);
    activate(0);
    return wrap;
  }

  function buildSlideView(payload) {
    var wrap = utils.make('div', 'slide-list');
    (payload.slides || []).forEach(function addSlide(slide) {
      var card = utils.make('article', 'slide-card');
      var head = utils.make('div', 'slide-head');
      var index = utils.make('span', 'slide-index', String(slide.index));
      var title = utils.make('strong', 'slide-title', slide.title || '');
      var body = utils.make('div', 'slide-lines');
      head.appendChild(index);
      head.appendChild(title);
      card.appendChild(head);
      (slide.lines || []).forEach(function addLine(line) {
        body.appendChild(utils.make('p', '', line));
      });
      card.appendChild(body);
      wrap.appendChild(card);
    });
    return wrap;
  }

  function buildArchiveView(payload) {
    var list = utils.make('div', 'archive-list');
    (payload.entries || []).forEach(function addEntry(entry) {
      var row = utils.make('div', 'archive-row');
      var icon = utils.make('span', 'archive-icon');
      var name = utils.make('span', 'archive-name', entry.name);
      var size = utils.make('span', 'archive-size', entry.dir ? '' : utils.formatBytes(entry.size));
      icon.appendChild(utils.icon(entry.dir ? 'folder' : 'file'));
      name.title = entry.name;
      row.appendChild(icon);
      row.appendChild(name);
      row.appendChild(size);
      list.appendChild(row);
    });
    return list;
  }

  function buildUnsupportedView(payload) {
    var wrap = utils.make('div', 'unsupported');
    var mark = utils.make('span', 'unsupported__mark');
    var title = utils.make('strong', 'unsupported__title',
      payload.type === 'missing' ? '原始文件不可用' : '暂不支持内嵌预览');
    var note = utils.make('p', 'unsupported__note',
      payload.note || payload.reason || '可用系统默认应用打开');
    var button;
    mark.appendChild(utils.icon('file'));
    wrap.appendChild(mark);
    wrap.appendChild(title);
    wrap.appendChild(note);
    if (payload.type !== 'missing') {
      button = utils.make('button', 'soft-btn unsupported__action js-preview-action');
      button.type = 'button';
      button.setAttribute('data-preview-action', 'open-file');
      button.appendChild(utils.icon('external'));
      button.appendChild(utils.make('span', '', '用默认应用打开'));
      wrap.appendChild(button);
    }
    return wrap;
  }

  function buildMediaView(payload) {
    var wrap = utils.make('div', 'media-view');
    var media;
    var meta = utils.make('div', 'media-meta');
    var fallback;
    var button;
    if (payload.mediaKind === 'video') {
      media = utils.make('video', 'media-player');
      media.controls = true;
      media.preload = 'metadata';
      media.setAttribute('playsinline', '');
    } else {
      media = utils.make('audio', 'media-player media-player--audio');
      media.controls = true;
      media.preload = 'metadata';
    }
    media.src = payload.mediaUrl;
    fallback = function showFallback() {
      if (!media.parentNode) {
        return;
      }
      utils.clear(wrap);
      wrap.appendChild(utils.make('p', 'media-fallback', '当前编码无法内嵌播放，请用默认应用打开。'));
      button = utils.make('button', 'soft-btn js-preview-action');
      button.type = 'button';
      button.setAttribute('data-preview-action', 'open-file');
      button.appendChild(utils.icon('external'));
      button.appendChild(utils.make('span', '', '用默认应用打开'));
      wrap.appendChild(button);
    };
    media.addEventListener('error', fallback);
    wrap.appendChild(media);
    meta.textContent = payload.ext + (payload.mime ? ' · ' + payload.mime : '');
    wrap.appendChild(meta);
    return wrap;
  }


  function sourceLabel(source) {
    var labels = {
      clipboard: '自动接住',
      manual: '快速便签',
      file: '拖入文件'
    };
    return labels[source] || '中转内容';
  }

  function PreviewLayer(options) {
    var opts = options || {};
    this.api = opts.api;
    this.dataLayer = opts.dataLayer;
    this.actions = opts.actions || {};
    this.layer = utils.byId('preview-layer');
    this.sheet = utils.byId('preview-sheet');
    this.activeId = null;
    this.opener = null;
    this.requestToken = 0;
    this.cache = {};
    this.cacheOrder = [];
    this.bind();
  }

  PreviewLayer.prototype.bind = function bind() {
    var self = this;
    utils.on(this.layer, 'click', function onBackdrop(event) {
      if (event.target === self.layer) {
        self.close();
      }
    });
    utils.on(this.sheet, 'click', function onSheetClick(event) {
      var actionElement = utils.closestByClass(event.target, 'js-preview-action');
      var action;
      var id;
      if (!actionElement) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      action = actionElement.getAttribute('data-preview-action');
      id = self.activeId;
      if (!id) {
        return;
      }
      self.handleAction(action, id, actionElement);
    });
  };

  PreviewLayer.prototype.rememberPreview = function rememberPreview(id, data) {
    var index = this.cacheOrder.indexOf(id);
    if (index !== -1) {
      this.cacheOrder.splice(index, 1);
    }
    this.cache[id] = data;
    this.cacheOrder.push(id);
    while (this.cacheOrder.length > PREVIEW_CACHE_LIMIT) {
      delete this.cache[this.cacheOrder.shift()];
    }
  };

  PreviewLayer.prototype.forgetPreview = function forgetPreview(id) {
    var index = this.cacheOrder.indexOf(id);
    delete this.cache[id];
    if (index !== -1) {
      this.cacheOrder.splice(index, 1);
    }
  };

  PreviewLayer.prototype.buildCardContent = function buildCardContent(draft) {
    var body = utils.make('div', 'card__body');
    var text;
    var firstLine;
    var rest;
    var lines;
    var media;
    var img;
    var sizeBadge;
    var domain;
    var code;
    var colorRow;
    var swatch;
    if (!draft) {
      return body;
    }

    if (draft.kind === 'image') {
      media = utils.make('div', 'card__media');
      img = utils.make('img');
      img.alt = draft.title || '剪贴板图片';
      img.draggable = false;
      img.loading = 'lazy';
      img.src = draft.image && draft.image.thumbUrl ? draft.image.thumbUrl : '';
      img.addEventListener('error', function imageFailed() {
        media.classList.add('is-broken');
      });
      media.appendChild(img);
      if (draft.image) {
        sizeBadge = utils.make('span', 'card__image-size', draft.image.width + ' × ' + draft.image.height);
        media.appendChild(sizeBadge);
      }
      body.appendChild(media);
      if (draft.title && draft.source === 'file') {
        body.appendChild(utils.make('div', 'card__title', draft.title));
      }
      return body;
    }

    if (draft.kind === 'link') {
      domain = utils.make('div', 'card__domain');
      domain.appendChild(utils.icon('link'));
      domain.appendChild(utils.make('span', '', utils.getDomain(draft.text)));
      body.appendChild(domain);
      body.appendChild(utils.make('div', 'card__link-title', utils.shortLinkPath(draft.text)));
      body.appendChild(utils.make('div', 'card__excerpt', draft.text));
      return body;
    }

    if (draft.kind === 'color') {
      colorRow = utils.make('div', 'card__color');
      swatch = utils.make('span', 'card__swatch');
      swatch.style.background = draft.text;
      colorRow.appendChild(swatch);
      colorRow.appendChild(utils.make('span', 'card__color-value', draft.text));
      body.appendChild(colorRow);
      body.appendChild(utils.make('div', 'card__excerpt', '点击查看与复制色值'));
      return body;
    }

    if (draft.kind === 'file') {
      var file = draft.file || {};
      var fileHead = utils.make('div', 'card__file-head');
      var fileIcon = utils.make('span', 'card__file-icon');
      var fileCopy = utils.make('div', 'card__file-copy');
      fileIcon.appendChild(utils.icon('file'));
      fileCopy.appendChild(utils.make('div', 'card__title', file.name || draft.title));
      fileCopy.appendChild(utils.make('div', 'card__file-meta', (file.ext ? file.ext.toUpperCase() : 'FILE') + ' · ' + utils.formatBytes(file.size) + (file.available === false ? ' · 已失效' : '')));
      fileHead.appendChild(fileIcon);
      fileHead.appendChild(fileCopy);
      body.appendChild(fileHead);
      body.appendChild(utils.make('div', 'card__excerpt card__excerpt--standalone', file.previewText ? utils.textPreview(file.previewText, 180) : '原始文件 · 拖出到其他应用，或在文件夹中定位'));
      return body;
    }

    if (draft.kind === 'code' || draft.kind === 'command') {
      code = utils.make('pre', 'card__code');
      code.textContent = extraPreview(draft.text, 300);
      body.appendChild(code);
      return body;
    }

    if (draft.kind === 'path') {
      body.appendChild(utils.make('div', 'card__title', algo.fileNameOf(draft.text)));
      body.appendChild(utils.make('div', 'card__path-label', draft.text));
      body.appendChild(utils.make('div', 'card__excerpt', '本地路径 · 点击预览全文'));
      return body;
    }

    if (draft.kind === 'email') {
      domain = utils.make('div', 'card__domain');
      domain.appendChild(utils.icon('mail'));
      domain.appendChild(utils.make('span', '邮件地址'));
      body.appendChild(domain);
      body.appendChild(utils.make('div', 'card__title', draft.text));
      body.appendChild(utils.make('div', 'card__excerpt', '点击预览或复制'));
      return body;
    }

    text = String(draft.text || '');
    lines = algo.normalizeNewlines(text).split('\n');
    firstLine = lines[0].replace(/^\s+|\s+$/g, '');
    rest = lines.slice(1).join('\n').replace(/^\s+|\s+$/g, '');
    if (!rest && text.length < 140) {
      body.appendChild(utils.make('div', 'card__excerpt card__excerpt--standalone', text || draft.summary));
      return body;
    }
    body.appendChild(utils.make('div', 'card__title', draft.title || firstLine || '文本内容'));
    body.appendChild(utils.make('div', 'card__excerpt', rest || draft.summary || utils.textPreview(text, 180)));
    return body;
  };

  PreviewLayer.prototype.buildMeta = function buildMeta(draft) {
    var meta = utils.make('div', 'card__meta');
    var iconName = draft.source === 'file' ? 'file' : (draft.kind === 'image' ? 'image' : 'clock');
    meta.appendChild(utils.icon(iconName));
    meta.appendChild(utils.make('span', '', sourceLabel(draft.source)));
    return meta;
  };

  PreviewLayer.prototype.open = function open(draft, opener) {
    if (!draft) {
      return;
    }
    this.activeId = draft.id;
    this.opener = opener || null;
    this.layer.hidden = false;
    this.requestToken += 1;
    this.render(draft, this.requestToken);
    utils.focusWithoutScroll(this.sheet.querySelector('[data-preview-action="close"]'));
  };

  PreviewLayer.prototype.close = function close() {
    if (this.layer.hidden) {
      return;
    }
    this.requestToken += 1;
    this.layer.hidden = true;
    this.activeId = null;
    utils.clear(this.sheet);
    if (this.opener && this.opener.focus) {
      utils.focusWithoutScroll(this.opener);
    }
    this.opener = null;
  };

  PreviewLayer.prototype.isOpen = function isOpen() {
    return !this.layer.hidden;
  };

  PreviewLayer.prototype.getActiveId = function getActiveId() {
    return this.activeId;
  };

  PreviewLayer.prototype.render = function render(draft, token) {
    var self = this;
    var head;
    var copyWrap;
    var titleWrap = utils.make('div', 'preview-head__copy');
    var kind = utils.make('span', 'preview-kind');
    var title = utils.make('h2', 'preview-title', draft.title || '未命名内容');
    var meta = utils.make('div', 'preview-meta');
    var body = utils.make('div', 'preview-body');
    var closeBtn = utils.make('button', 'icon-btn preview-close js-preview-action');
    var actions;
    var extra;
    var main;
    var detailBits = [];
    kind.appendChild(utils.icon(algo.kindIcon(draft.kind)));
    kind.appendChild(utils.make('span', '', draft.kindLabel || algo.kindLabel(draft.kind)));
    closeBtn.type = 'button';
    closeBtn.setAttribute('data-preview-action', 'close');
    closeBtn.setAttribute('aria-label', '关闭预览');
    closeBtn.appendChild(utils.icon('x'));

    titleWrap.appendChild(kind);
    titleWrap.appendChild(title);
    detailBits.push(utils.formatDateTime(draft.createdAt));
    detailBits.push(sourceLabel(draft.source));
    if (draft.kind === 'image' && draft.image) {
      detailBits.push(draft.image.width + ' × ' + draft.image.height);
      detailBits.push(utils.formatBytes(draft.image.bytes));
    } else if (draft.kind === 'file' && draft.file) {
      detailBits.push((draft.file.ext || 'FILE').toUpperCase());
      detailBits.push(utils.formatBytes(draft.file.size));
      detailBits.push(draft.file.available === false ? '原始文件已失效' : '文件可用');
    } else if (draft.chars) {
      detailBits.push(draft.chars + ' 字符');
      if (draft.lines > 1) {
        detailBits.push(draft.lines + ' 行');
      }
    }
    detailBits.push('已复制 ' + draft.copyCount + ' 次');
    detailBits.forEach(function addMeta(bit, index) {
      if (index > 0) {
        meta.appendChild(utils.make('span', 'meta-dot'));
      }
      meta.appendChild(utils.make('span', '', bit));
    });
    titleWrap.appendChild(meta);

    head = utils.make('div', 'preview-head');
    head.appendChild(titleWrap);
    head.appendChild(closeBtn);

    this.renderBody(body, draft, token);

    actions = utils.make('div', 'preview-actions');
    extra = utils.make('div', 'preview-actions__extra');
    main = utils.make('div', 'preview-actions__main');

    extra.appendChild(this.actionButton('pin', draft.pinned ? '取消置顶' : '置顶', 'pin', 'soft-btn'));
    if (draft.kind === 'file' || draft.sourcePath) {
      extra.appendChild(this.actionButton('open-file', '打开', 'external', 'soft-btn'));
      extra.appendChild(this.actionButton('reveal', '定位', 'folder', 'soft-btn'));
    }
    extra.appendChild(this.actionButton('export', '导出', 'download', 'soft-btn'));
    extra.appendChild(this.actionButton('delete', '移出', 'trash', 'soft-btn soft-btn--danger'));

    if (draft.kind === 'link') {
      main.appendChild(this.actionButton('open', '打开链接', 'external', 'preview-link-btn'));
    }
    if (draft.kind === 'email') {
      main.appendChild(this.actionButton('open', '写邮件', 'mail', 'preview-link-btn'));
    }
    copyWrap = this.actionButton('copy', draft.kind === 'file' ? '复制路径' : '复制内容', 'copy', 'primary-btn');
    main.appendChild(copyWrap);

    actions.appendChild(extra);
    actions.appendChild(main);

    utils.clear(this.sheet);
    this.sheet.appendChild(head);
    this.sheet.appendChild(body);
    this.sheet.appendChild(actions);

    if (draft.kind === 'image') {
      this.loadImage(draft, token);
    }

    if (self.dataLayer) {
      // Keeps a reference so the active preview can be refreshed after pin changes.
      self.activeDraft = draft;
    }
  };

  PreviewLayer.prototype.actionButton = function actionButton(action, label, iconName, className) {
    var button = utils.make('button', className + ' js-preview-action');
    button.type = 'button';
    button.setAttribute('data-preview-action', action);
    button.appendChild(utils.icon(iconName));
    button.appendChild(utils.make('span', '', label));
    return button;
  };

  PreviewLayer.prototype.renderBody = function renderBody(body, draft, token) {
    var text;
    var pre;
    var linkCard;
    var domain;
    var pathCard;
    var colorBox;
    var swatch;
    if (draft.kind === 'image') {
      body.appendChild(utils.make('div', 'preview-skeleton'));
      return;
    }
    if (draft.kind === 'link') {
      linkCard = utils.make('div', 'preview-link-card');
      domain = utils.make('div', 'preview-link-card__domain');
      domain.appendChild(utils.icon('link'));
      domain.appendChild(utils.make('span', '', utils.getDomain(draft.text)));
      linkCard.appendChild(domain);
      linkCard.appendChild(utils.make('div', 'preview-link-card__url', draft.text));
      body.appendChild(linkCard);
      return;
    }
    if (draft.kind === 'color') {
      colorBox = utils.make('div', 'preview-color');
      swatch = utils.make('span', 'preview-color__swatch');
      swatch.style.background = draft.text;
      colorBox.appendChild(swatch);
      colorBox.appendChild(utils.make('span', 'preview-color__value', draft.text));
      body.appendChild(colorBox);
      return;
    }
    if (draft.kind === 'path') {
      pathCard = utils.make('div', 'preview-path');
      pathCard.appendChild(utils.icon('folder'));
      pathCard.appendChild(utils.make('span', '', draft.text));
      body.appendChild(pathCard);
      return;
    }
    if (draft.kind === 'file') {
      this.renderFileBody(body, draft, token);
      return;
    }
    if (draft.kind === 'email') {
      var emailCard = utils.make('div', 'preview-link-card');
      var emailDomain = utils.make('div', 'preview-link-card__domain');
      emailDomain.appendChild(utils.icon('mail'));
      emailDomain.appendChild(utils.make('span', '', '邮件地址'));
      emailCard.appendChild(emailDomain);
      emailCard.appendChild(utils.make('div', 'preview-link-card__url', draft.text));
      body.appendChild(emailCard);
      return;
    }
    text = String(draft.text || '');
    pre = utils.make('pre', 'preview-text');
    if (draft.kind === 'code' || draft.kind === 'command') {
      pre.className = 'preview-text preview-text--code';
    }
    pre.textContent = text;
    body.appendChild(pre);
  };

  PreviewLayer.prototype.renderFileBody = function renderFileBody(body, draft, token) {
    var self = this;
    var file = draft.file || {};
    var shell = utils.make('div', 'file-preview');
    var loading = utils.make('div', 'file-preview__loading');
    var spinner = utils.make('span', 'preview-skeleton__spinner');
    var loadingText = utils.make('span', '', '正在准备文件预览…');

    loading.appendChild(spinner);
    loading.appendChild(loadingText);
    shell.appendChild(loading);
    body.appendChild(shell);

    if (!this.api.getFilePreview) {
      utils.clear(shell);
      shell.appendChild(buildUnsupportedView({
        type: 'unsupported',
        reason: '当前版本没有文件预览接口'
      }));
      return;
    }

    this.api.getFilePreview(draft.id).then(function afterPreview(payload) {
      var note;
      var content;
      var pathRow;
      var pathText;
      var safeHtml;
      if (token !== self.requestToken || self.activeId !== draft.id) {
        return;
      }
      utils.clear(shell);
      if (!payload) {
        payload = { type: 'unsupported', reason: '没有可用的预览数据' };
      }
      if (payload.note || payload.converter) {
        note = utils.make('div', 'doc-note');
        note.textContent = (payload.converter ? payload.converter + ' · ' : '') + (payload.note || '');
        shell.appendChild(note);
      }
      if (payload.thumbnail && (payload.type === 'html' || payload.type === 'slides')) {
        content = utils.make('div', 'doc-thumb');
        content.appendChild((function buildThumb() {
          var image = utils.make('img');
          image.src = payload.thumbnail;
          image.alt = '文件缩略图';
          image.draggable = false;
          return image;
        }()));
        shell.appendChild(content);
      }
      if (payload.type === 'pdf') {
        if (!payload.pages || !payload.pages.length) {
          shell.appendChild(buildUnsupportedView({ type: 'unsupported', reason: '没有可显示的 PDF 页面' }));
        } else {
          shell.appendChild(buildPdfView(payload));
        }
      } else if (payload.type === 'html') {
        safeHtml = sanitizeDocHtml(payload.html || '');
        if (!safeHtml.replace(/<[^>]*>/g, '').replace(/\s+/g, '') && safeHtml.indexOf('<img') === -1) {
          shell.appendChild(buildUnsupportedView({ type: 'unsupported', reason: '文档中没有可显示的内容' }));
        } else {
          content = utils.make('div', 'doc-html');
          content.innerHTML = safeHtml;
          shell.appendChild(content);
        }
      } else if (payload.type === 'sheet') {
        shell.appendChild(buildSheetView(payload));
      } else if (payload.type === 'slides') {
        shell.appendChild(buildSlideView(payload));
      } else if (payload.type === 'archive') {
        shell.appendChild(buildArchiveView(payload));
      } else if (payload.type === 'media') {
        shell.appendChild(buildMediaView(payload));
      } else if (payload.type === 'image') {
        content = utils.make('div', 'preview-media preview-media--file');
        content.appendChild((function buildImage() {
          var image = utils.make('img');
          image.src = payload.dataUrl;
          image.alt = draft.title || '文件预览';
          image.draggable = false;
          return image;
        }()));
        shell.appendChild(content);
      } else if (payload.type === 'text') {
        content = utils.make('pre', 'preview-text preview-text--code');
        content.textContent = payload.text || '（文件为空）';
        shell.appendChild(content);
      } else {
        shell.appendChild(buildUnsupportedView(payload));
      }
      if (file.path) {
        pathRow = utils.make('div', 'preview-file-path');
        pathRow.appendChild(utils.icon('folder'));
        pathText = utils.make('span', '', file.path);
        pathText.title = file.path;
        pathRow.appendChild(pathText);
        shell.appendChild(pathRow);
      }
    }).catch(function previewFailed(error) {
      if (token !== self.requestToken || self.activeId !== draft.id) {
        return;
      }
      utils.clear(shell);
      shell.appendChild(buildUnsupportedView({
        type: 'unsupported',
        reason: error && error.message ? error.message : '预览加载失败'
      }));
    });
  };

  PreviewLayer.prototype.loadImage = function loadImage(draft, token) {
    var self = this;
    var body;
    var cached = this.cache[draft.id];
    if (cached) {
      this.renderImage(body = this.sheet.querySelector('.preview-body'), draft, cached);
      return;
    }
    this.api.getPreview(draft.id).then(function afterPreview(result) {
      if (token !== self.requestToken || self.activeId !== draft.id) {
        return;
      }
      if (!result || !result.dataUrl) {
        throw new Error('图片预览不可用');
      }
      self.rememberPreview(draft.id, result.dataUrl);
      body = self.sheet.querySelector('.preview-body');
      if (body) {
        self.renderImage(body, draft, result.dataUrl);
      }
    }).catch(function onError(error) {
      if (token !== self.requestToken || self.activeId !== draft.id) {
        return;
      }
      body = self.sheet.querySelector('.preview-body');
      if (body) {
        utils.clear(body);
        var failed = utils.make('div', 'preview-skeleton');
        failed.appendChild(utils.make('span', 'preview-error', '图片预览加载失败：' + (error && error.message ? error.message : '未知错误')));
        body.appendChild(failed);
      }
    });
  };

  PreviewLayer.prototype.renderImage = function renderImage(body, draft, dataUrl) {
    var media;
    var img;
    utils.clear(body);
    media = utils.make('div', 'preview-media');
    img = utils.make('img');
    img.alt = draft.title || '剪贴板图片';
    img.src = dataUrl;
    img.draggable = false;
    media.appendChild(img);
    body.appendChild(media);
  };

  PreviewLayer.prototype.handleAction = function handleAction(action, id, trigger) {
    var self = this;
    var draft = this.dataLayer ? this.dataLayer.getDraft(id) : null;
    if (!draft) {
      return;
    }
    if (action === 'close') {
      this.close();
      return;
    }
    if (action === 'copy' && this.actions.copy) {
      this.actions.copy(draft);
      return;
    }
    if (action === 'export' && this.actions.exportDraft) {
      this.actions.exportDraft(draft);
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
    if (action === 'open-file' && this.actions.openFile) {
      this.actions.openFile(draft);
      return;
    }
    if (action === 'reveal' && this.actions.revealFile) {
      this.actions.revealFile(draft);
      return;
    }
    if (action === 'delete' && this.actions.removeDraft) {
      this.actions.removeDraft(draft).then(function afterDelete(deleted) {
        if (deleted) {
          self.forgetPreview(id);
          self.close();
        }
      });
      return;
    }
    if (action === 'pin' && this.actions.togglePin) {
      this.actions.togglePin(draft).then(function afterPin(updated) {
        if (!updated || !self.activeId) {
          return;
        }
        var label = trigger.querySelector('span');
        if (label) {
          label.textContent = updated.pinned ? '取消置顶' : '置顶';
        }
      });
    }
  };

  function extraPreview(text, max) {
    var value = algo.normalizeNewlines(String(text || ''));
    if (value.length <= max) {
      return value;
    }
    return value.slice(0, max - 1) + '\u2026';
  }

  FC.PreviewLayer = PreviewLayer;
}());
