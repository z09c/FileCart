'use strict';

var fs = require('fs');
var path = require('path');
var electron = require('electron');
var app = electron.app;
var clipboard = electron.clipboard;
var Menu = electron.Menu;
var Tray = electron.Tray;
var globalShortcut = electron.globalShortcut;
var nativeImage = electron.nativeImage;
var protocol = electron.protocol;

var constants = require('./src/main/constants');
var WindowManager = require('./src/main/window-manager').WindowManager;
var SettingsStore = require('./src/main/settings-store').SettingsStore;
var PreviewService = require('./src/main/preview-service').PreviewService;
var FilePreviewService = require('./src/main/file-preview-service').FilePreviewService;
var registerMediaProtocol = require('./src/main/media-protocol').registerMediaProtocol;
var DraftStore = require('./src/main/draft-store').DraftStore;
var DraftEngine = require('./src/main/draft-engine').DraftEngine;
var ClipboardWatcher = require('./src/main/clipboard-watcher').ClipboardWatcher;
var TransferService = require('./src/main/transfer-service').TransferService;
var IpcRouter = require('./src/main/ipc-router').IpcRouter;

var isDev = process.argv.indexOf('--dev') !== -1;
var isSmoke = process.argv.indexOf('--smoke-test') !== -1;
var state = {
  tray: null,
  watcher: null,
  windowManager: null,
  store: null,
  router: null,
  servicesReady: false
};

app.isQuitting = false;
app.setName('FileCart');

protocol.registerSchemesAsPrivileged([{
  scheme: 'filecart-media',
  privileges: {
    standard: true,
    secure: true,
    supportFetchAPI: true,
    stream: true,
    corsEnabled: true
  }
}]);

if (process.platform === 'win32') {
  app.setAppUserModelId('com.filecart.desktop');
}

if (isSmoke) {
  app.setPath('userData', process.env.FILECART_SMOKE_DATA || path.join(__dirname, '.smoke-user-data'));
}

var hasLock = app.requestSingleInstanceLock();
if (!hasLock) {
  app.quit();
} else {
  app.on('second-instance', function onSecondInstance() {
    if (state.windowManager) {
      state.windowManager.showExpanded();
    }
  });
  app.whenReady().then(bootstrap).catch(function startupError(error) {
    electron.dialog.showErrorBox('FileCart 无法启动', String(error && error.stack ? error.stack : error));
    app.quit();
  });
}

app.on('web-contents-created', function hardenWebContents(event, contents) {
  contents.setWindowOpenHandler(function denyWindow() {
    return { action: 'deny' };
  });
  contents.on('will-navigate', function preventNavigation(navEvent) {
    navEvent.preventDefault();
  });
  contents.on('will-attach-webview', function preventWebview(webviewEvent) {
    webviewEvent.preventDefault();
  });
});

app.on('window-all-closed', function keepAlive() {
  if (app.isQuitting) {
    app.quit();
  }
});

app.on('before-quit', function beforeQuit() {
  app.isQuitting = true;
  if (state.watcher) {
    state.watcher.stop();
  }
  if (state.store) {
    state.store.flushSync();
  }
});

app.on('will-quit', function cleanup() {
  globalShortcut.unregisterAll();
  if (state.tray && !state.tray.isDestroyed()) {
    state.tray.destroy();
    state.tray = null;
  }
});

function bootstrap() {
  var userDataDir = app.getPath('userData');
  var settingsStore = new SettingsStore({
    userDataDir: userDataDir
  });
  var previewService = new PreviewService({
    userDataDir: userDataDir
  });
  var draftStore = new DraftStore({
    userDataDir: userDataDir,
    maxDrafts: settingsStore.get().maxDrafts,
    onDropDraft: function onDropDraft(record) {
      if (previewService) {
        previewService.removeImage(record.image);
      }
    }
  });
  var draftEngine = new DraftEngine({
    previewService: previewService
  });
  var transferService = new TransferService({
    previewService: previewService,
    userDataDir: userDataDir,
    iconPath: path.join(__dirname, 'assets', 'tray.png')
  });
  var filePreviewService = new FilePreviewService({
    userDataDir: userDataDir
  });
  registerMediaProtocol(draftStore);
  var windowManager = new WindowManager({
    app: app,
    settingsStore: settingsStore,
    preloadPath: path.join(__dirname, 'preload.js'),
    rendererPath: path.join(__dirname, 'src', 'renderer', 'index.html'),
    isDev: isDev
  });
  var router = new IpcRouter({
    app: app,
    windowManager: windowManager,
    store: draftStore,
    engine: draftEngine,
    previewService: previewService,
    filePreviewService: filePreviewService,
    transferService: transferService,
    settingsStore: settingsStore
  });

  state.windowManager = windowManager;
  state.store = draftStore;
  state.router = router;
  state.transferService = transferService;
  state.servicesReady = true;

  Menu.setApplicationMenu(null);
  router.register();
  router.applySettingsRuntime(settingsStore.get());

  windowManager.create();
  windowManager.sendModeOnLoad();
  createTray(windowManager);

  state.watcher = new ClipboardWatcher({
    settingsStore: settingsStore,
    engine: draftEngine,
    onDraft: function onDraft(draft) {
      var result = draftStore.add(draft);
      if (result.added) {
        router.broadcastNewDraft(result.draft);
      }
    },
    onError: function onWatcherError(error) {
      if (isDev) {
        console.error('[FileCart clipboard]', error);
      }
    }
  });
  state.watcher.start();

  globalShortcut.register('CommandOrControl+Shift+V', function toggleFileCart() {
    if (!windowManager.isAlive()) {
      return;
    }
    if (!windowManager.getWindow().isVisible()) {
      windowManager.showExpanded();
      return;
    }
    windowManager.toggle();
  });

  if (isDev && windowManager.getWindow()) {
    windowManager.getWindow().webContents.openDevTools({ mode: 'detach' });
  }

  if (isSmoke) {
    runSmokeCapture(windowManager);
  }
}

function createTray(windowManager) {
  var iconPath = path.join(__dirname, 'assets', 'tray.png');
  var trayImage;
  var menu;
  if (!fs.existsSync(iconPath)) {
    return;
  }
  trayImage = nativeImage.createFromPath(iconPath);
  if (trayImage.isEmpty()) {
    return;
  }
  state.tray = new Tray(trayImage.resize({ width: 16, height: 16, quality: 'best' }));
  state.tray.setToolTip('FileCart · 中转站');
  menu = Menu.buildFromTemplate([
    {
      label: '展开 FileCart',
      click: function expandFromTray() {
        windowManager.showExpanded();
      }
    },
    {
      label: '收起为悬浮球',
      click: function collapseFromTray() {
        windowManager.collapse(false);
      }
    },
    { type: 'separator' },
    {
      label: '退出 FileCart',
      click: function quitFromTray() {
        app.isQuitting = true;
        app.quit();
      }
    }
  ]);
  state.tray.setContextMenu(menu);
  state.tray.on('click', function onTrayClick() {
    var win = windowManager.getWindow();
    if (!win) {
      return;
    }
    if (!win.isVisible() || windowManager.getMode() === 'collapsed') {
      windowManager.showExpanded();
    } else {
      windowManager.collapse(false);
    }
  });
}

function runSmokeCapture(windowManager) {
  var outDir = process.env.FILECART_SMOKE_OUT || path.join(__dirname, 'artifacts');
  var smokeUserData = app.getPath('userData');
  var win = windowManager.getWindow();
  var js = function runInRenderer(code) {
    return win.webContents.executeJavaScript(code, true);
  };
  var capture = function capture(name) {
    return win.webContents.capturePage().then(function save(image) {
      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true });
      }
      fs.writeFileSync(path.join(outDir, name), image.toPNG());
    });
  };
  var writeJson = function writeState(name, value) {
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }
    fs.writeFileSync(path.join(outDir, name), JSON.stringify(value, null, 2), 'utf8');
  };
  win.webContents.on('render-process-gone', function onGone(event, details) {
    writeJson('renderer-gone.json', details);
  });
  win.webContents.once('did-finish-load', function afterLoad() {
    setTimeout(function captureCollapsed() {
      js('(function () { return { badgeHidden: document.getElementById("ball-badge").hidden, badgeText: document.getElementById("ball-badge").textContent, bodyMode: document.body.getAttribute("data-mode"), cards: document.querySelectorAll(".card").length }; }())').then(function saveCollapsedState(state) {
        writeJson('filecart-collapsed-state.json', state);
        return capture('filecart-collapsed.png');
      }).then(function expanded() {
        return js('document.getElementById("ball").click(); true;');
      }).then(function waitForExpandedWindow() {
        setTimeout(function captureOpen() {
          capture('filecart-expanded.png').then(function diagnostics() {
            return js('(function () { return { badgeHidden: document.getElementById("ball-badge").hidden, badgeText: document.getElementById("ball-badge").textContent, bodyMode: document.body.getAttribute("data-mode"), cards: document.querySelectorAll(".card").length, bootError: !document.getElementById("boot-error").hidden }; }())');
          }).then(function saveState(state) {
            writeJson('filecart-state.json', state);
            return js('(function () { var card = document.querySelector(".card[data-id=\\"d_demo_image\\"]"); FC.app.previewLayer.open(FC.app.dataLayer.getDraft("d_demo_image"), card); return true; }())');
          }).then(function waitPreview() {
            return new Promise(function executor(resolve) {
              setTimeout(resolve, 850);
            });
          }).then(function capturePreview() {
            return capture('filecart-preview.png');
          }).then(function openFilePreview() {
            return js('(function () { var card = document.querySelector(".card[data-id=\\"d_demo_file\\"]"); FC.app.previewLayer.open(FC.app.dataLayer.getDraft("d_demo_file"), card); return true; }())');
          }).then(function waitFilePreview() {
            return new Promise(function executor(resolve) {
              setTimeout(resolve, 450);
            });
          }).then(function captureFilePreview() {
            return capture('filecart-file-preview.png');
          }).then(function enterSelection() {
            return js('(function () { FC.app.previewLayer.close(); document.getElementById("btn-multiselect").click(); var drafts = FC.app.dataLayer.getVisibleDrafts(); if (drafts[0]) { FC.app.toggleSelected(drafts[0].id); } if (drafts[1]) { FC.app.toggleSelected(drafts[1].id); } var info = document.querySelector(".selection-bar__info"); var infoStyle = getComputedStyle(info); var infoRect = info.getBoundingClientRect(); return { mode: FC.app.selectionMode, count: FC.app.selectedList().length, barVisible: !document.getElementById("selection-bar").hidden, infoRect: { x: infoRect.x, y: infoRect.y, w: infoRect.width, h: infoRect.height }, infoDisplay: infoStyle.display, infoVisibility: infoStyle.visibility, infoOpacity: infoStyle.opacity, infoColor: infoStyle.color, infoHtml: info.innerHTML }; }())');
          }).then(function saveSelectionState(state) {
            writeJson('filecart-selection-state.json', state);
            return new Promise(function executor(resolve) {
              setTimeout(resolve, 2500);
            });
          }).then(function captureSelection() {
            return capture('filecart-selection.png');
          }).then(function openSettings() {
            return js('FC.app.exitSelectionMode(false); FC.app.settingsLayer.open(); true;');
          }).then(function waitSettings() {
            return new Promise(function executor(resolve) {
              setTimeout(resolve, 800);
            });
          }).then(function captureSettings() {
            return capture('filecart-settings.png');
          }).then(function scrollSettings() {
            return js('document.getElementById("settings-scroll").scrollTop = 9999; true;');
          }).then(function waitSettingsBottom() {
            return new Promise(function executor(resolve) {
              setTimeout(resolve, 350);
            });
          }).then(function captureSettingsBottom() {
            return capture('filecart-settings-bottom.png');
          }).then(function darkMode() {
            return js('FC.app.settingsLayer.close(); document.documentElement.setAttribute("data-theme", "dark"); true;');
          }).then(function waitDark() {
            return new Promise(function executor(resolve) {
              setTimeout(resolve, 1100);
            });
          }).then(function inspectDark() {
            return js('(function () { var card = document.querySelector(".card"); var title = card.querySelector(".card__title, .card__link-title, .card__excerpt"); var filter = document.querySelector(".filter-chip:not(.is-active)"); return { cardOpacity: getComputedStyle(card).opacity, titleColor: title ? getComputedStyle(title).color : "", filterColor: filter ? getComputedStyle(filter).color : "", theme: document.documentElement.getAttribute("data-theme") }; }())');
          }).then(function saveDarkState(state) {
            writeJson('filecart-dark-state.json', state);
            return capture('filecart-dark.png');
          }).then(function testContextMenu() {
            return js('(function () { document.documentElement.setAttribute("data-theme", "light"); var card = document.querySelector(".card"); var rect = card.getBoundingClientRect(); FC.app.algorithmLayer.openCardMenu(FC.app.dataLayer.getDraft(card.getAttribute("data-id")), rect.left + 48, rect.top + 54, card); return { open: !document.getElementById("context-menu").hidden, items: document.querySelectorAll("#context-menu .context-menu__item").length }; }())');
          }).then(function saveMenuState(state) {
            writeJson('filecart-menu-state.json', state);
            return new Promise(function executor(resolve) {
              setTimeout(resolve, 700);
            });
          }).then(function captureMenu() {
            return capture('filecart-context-menu.png');
          }).then(function copyViaMenu() {
            return js('FC.app.contextMenu.choose("copy"); true;');
          }).then(function waitForCopy() {
            return new Promise(function executor(resolve) {
              setTimeout(resolve, 450);
            });
          }).then(function checkCopy() {
            writeJson('filecart-copy-state.json', { clipboard: String(clipboard.readText() || '').slice(0, 120) });
            return js('FC.app.settingsLayer.commit({ accent: "ocean" }, true); true;');
          }).then(function waitForSettings() {
            return new Promise(function executor(resolve) {
              setTimeout(resolve, 550);
            });
          }).then(function checkSettings() {
            return js('(function () { return { accent: document.documentElement.getAttribute("data-accent"), stored: FC.app.dataLayer.getSettings().accent }; }())');
          }).then(function saveSettingsState(state) {
            writeJson('filecart-settings-state.json', state);
            return js('FC.app.settingsLayer.commit({ accent: "aurora", appearance: "light" }, true); true;');
          }).then(function testClipboardWatcher() {
            clipboard.writeText('FileCart smoke clipboard ' + Date.now());
            return new Promise(function executor(resolve) {
              setTimeout(resolve, 1700);
            });
          }).then(function checkClipboardWatcher() {
            return js('(function () { var found = false; FC.app.dataLayer.drafts.forEach(function (draft) { if (String(draft.text || "").indexOf("FileCart smoke clipboard") === 0) { found = true; } }); return { captured: found, total: FC.app.dataLayer.total(), cards: document.querySelectorAll(".card").length }; }())');
          }).then(function saveClipboardState(state) {
            writeJson('filecart-clipboard-state.json', state);
            var demoImagePath = path.join(smokeUserData, 'cache', 'images', 'img_demo.png');
            if (fs.existsSync(demoImagePath)) {
              clipboard.writeImage(nativeImage.createFromPath(demoImagePath));
            }
            return new Promise(function executor(resolve) {
              setTimeout(resolve, 1900);
            });
          }).then(function checkImageWatcher() {
            return js('(function () { var images = FC.app.dataLayer.drafts.filter(function (draft) { return draft.kind === "image"; }); return { imageDrafts: images.length, hasThumb: !!(images[0] && images[0].image && images[0].image.thumbUrl) }; }())');
          }).then(function saveImageState(state) {
            var imageCacheDir = path.join(smokeUserData, 'cache', 'images');
            state.cacheImages = fs.existsSync(imageCacheDir) ? fs.readdirSync(imageCacheDir).length : 0;
            writeJson('filecart-image-state.json', state);
            return js('(function () { var drafts = FC.app.dataLayer.drafts.slice(0, 3); var ids = drafts.map(function (draft) { return draft.id; }); return FC.app.dataLayer.copyDrafts(ids).then(function (result) { return { ids: ids, count: result.count }; }); }())');
          }).then(function saveBatchState(state) {
            writeJson('filecart-batch-state.json', state);
            writeJson('filecart-batch-clipboard.json', {
              text: String(clipboard.readText() || '').slice(0, 600),
              htmlLength: String(clipboard.readHTML() || '').length
            });
            var sampleFilePath = path.join(smokeUserData, 'samples', 'transfer-brief.md');
            return js('FC.app.dataLayer.importFile({ kind: "file", path: ' + JSON.stringify(sampleFilePath) + ' }).then(function (draft) { return { kind: draft.kind, title: draft.title, hasFile: !!(draft.file && draft.file.path) }; })');
          }).then(function saveFileImportState(imported) {
            writeJson('filecart-file-import-state.json', imported);
            return state.transferService.getDragFiles(state.store.getAll().slice(0, 4));
          }).then(function saveDragFiles(result) {
            writeJson('filecart-drag-prepare.json', {
              count: result.files.length,
              files: result.files.map(function basename(filePath) { return path.basename(filePath); })
            });
            return js('(function () { FC.app.dataLayer.setQuery("__filecart_no_match__"); FC.app.renderAll(); return { emptyVisible: !document.getElementById("empty-state").hidden, title: document.getElementById("empty-title").textContent }; }())');
          }).then(function saveSearchState(state) {
            writeJson('filecart-search-state.json', state);
            return js('(function () { var drafts = FC.app.dataLayer.drafts.slice(-2); var ids = drafts.map(function (draft) { return draft.id; }); return FC.app.dataLayer.deleteDrafts(ids).then(function (result) { return { deleted: result.deletedIds.length, total: result.total }; }); }())');
          }).then(function saveBatchDeleteState(state) {
            writeJson('filecart-batch-delete-state.json', state);
            app.isQuitting = true;
            app.quit();
          }).catch(function captureError(error) {
            writeJson('smoke-error.json', { message: String(error) });
            app.isQuitting = true;
            app.quit();
          });
        }, 1400);
      });
    }, 1500);
  });
}
