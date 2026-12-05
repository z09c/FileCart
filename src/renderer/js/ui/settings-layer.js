'use strict';

(function bootstrapSettingsLayer() {
  var FC = window.FC = window.FC || {};
  var utils = FC.utils;

  function SettingsLayer(options) {
    var opts = options || {};
    this.api = opts.api;
    this.dataLayer = opts.dataLayer;
    this.actions = opts.actions || {};
    this.shelfView = utils.byId('shelf-view');
    this.settingsView = utils.byId('settings-view');
    this.settingsScroll = utils.byId('settings-scroll');
    this.cacheSummary = utils.byId('cache-summary');
    this.opened = false;
    this.bind();
  }

  SettingsLayer.prototype.bind = function bind() {
    var self = this;
    Array.prototype.slice.call(document.querySelectorAll('[data-setting]')).forEach(function bindSetting(control) {
      utils.on(control, 'change', function onSettingChange() {
        var key = control.getAttribute('data-setting');
        var patch = {};
        if (control.type === 'checkbox') {
          patch[key] = control.checked;
        } else if (key === 'maxDrafts') {
          patch[key] = parseInt(control.value, 10);
        } else {
          patch[key] = control.value;
        }
        self.commit(patch, true);
      });
    });

    utils.on(utils.byId('appearance-segmented'), 'click', function onAppearance(event) {
      var target = event.target.closest ? event.target.closest('[data-appearance]') : null;
      var value;
      if (!target) {
        return;
      }
      value = target.getAttribute('data-appearance');
      self.applyOptimistic({ appearance: value });
      self.commit({ appearance: value }, false);
    });

    utils.on(utils.byId('accent-picker'), 'click', function onAccent(event) {
      var target = event.target.closest ? event.target.closest('[data-accent-value]') : null;
      var value;
      if (!target) {
        return;
      }
      value = target.getAttribute('data-accent-value');
      self.applyOptimistic({ accent: value });
      self.commit({ accent: value }, false);
    });

    utils.on(utils.byId('btn-settings-back'), 'click', function onBack() {
      self.close();
    });

    utils.on(utils.byId('btn-clear-cache'), 'click', function onClearCache() {
      self.clearCache();
    });

    utils.on(utils.byId('btn-open-data'), 'click', function onOpenData() {
      self.api.openDataFolder().then(function opened(result) {
        if (result && !result.opened) {
          self.report('无法打开数据目录', 'error');
        }
      }).catch(function failed(error) {
        self.report(error && error.message ? error.message : '打开失败', 'error');
      });
    });

    utils.on(utils.byId('btn-clear-all'), 'click', function onClearAll() {
      self.clearAll();
    });

    utils.on(utils.byId('btn-reset-settings'), 'click', function onReset() {
      self.resetSettings();
    });

    utils.on(utils.byId('btn-quit'), 'click', function onQuit() {
      self.quit();
    });
  };

  SettingsLayer.prototype.report = function report(message, type) {
    if (this.actions.toast) {
      this.actions.toast(message, type);
    }
  };

  SettingsLayer.prototype.applyOptimistic = function applyOptimistic(patch) {
    var next = {};
    var key;
    var current = this.dataLayer.getSettings();
    for (key in current) {
      if (Object.prototype.hasOwnProperty.call(current, key)) {
        next[key] = current[key];
      }
    }
    for (key in patch) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) {
        next[key] = patch[key];
      }
    }
    this.dataLayer.updateSettingsLocal(next);
    this.apply(next, false);
  };

  SettingsLayer.prototype.commit = function commit(patch, syncControls) {
    var self = this;
    this.applyOptimistic(patch);
    this.dataLayer.updateSettings(patch).then(function afterUpdate(result) {
      self.apply(result.settings, true);
      if (syncControls) {
        self.syncControls(result.settings);
      }
    }).catch(function onError(error) {
      self.api.getSettings().then(function reloaded(result) {
        var settings = result && result.settings ? result.settings : self.dataLayer.getSettings();
        self.dataLayer.updateSettingsLocal(settings);
        self.apply(settings, true);
        self.syncControls(settings);
      }).catch(function reloadFailed() {
        self.apply(self.dataLayer.getSettings(), true);
        self.syncControls(self.dataLayer.getSettings());
      });
      self.report(error && error.message ? error.message : '设置保存失败', 'error');
    });
  };

  SettingsLayer.prototype.apply = function apply(settings, syncControls) {
    var root = document.documentElement;
    var appearance = settings.appearance || 'auto';
    var accent = settings.accent || 'aurora';
    if (root.getAttribute('data-theme') !== appearance) {
      root.setAttribute('data-theme', appearance);
    }
    if (root.getAttribute('data-accent') !== accent) {
      root.setAttribute('data-accent', accent);
    }
    utils.toggleClass(root, 'is-reduced-motion', settings.reduceMotion === true);
    var dot = utils.byId('live-dot');
    var listenerLabel = utils.byId('listener-label');
    if (dot) {
      dot.classList.toggle('is-paused', !settings.captureEnabled);
    }
    if (listenerLabel) {
      listenerLabel.textContent = settings.captureEnabled ? '自动探测中' : '仅手动拖入';
    }
    if (syncControls) {
      this.syncControls(settings);
    }
    if (this.actions.onSettingsApplied) {
      this.actions.onSettingsApplied(settings);
    }
  };

  SettingsLayer.prototype.syncControls = function syncControls(settings) {
    var self = this;
    Array.prototype.slice.call(document.querySelectorAll('[data-setting]')).forEach(function sync(control) {
      var key = control.getAttribute('data-setting');
      if (!(key in settings)) {
        return;
      }
      if (control.type === 'checkbox') {
        control.checked = settings[key] === true;
      } else {
        control.value = String(settings[key]);
      }
    });
    var segmented = utils.byId('appearance-segmented');
    if (segmented) {
      Array.prototype.slice.call(segmented.querySelectorAll('[data-appearance]')).forEach(function mark(button) {
        button.classList.toggle('is-active', button.getAttribute('data-appearance') === settings.appearance);
      });
    }
    var accentPicker = utils.byId('accent-picker');
    if (accentPicker) {
      Array.prototype.slice.call(accentPicker.querySelectorAll('[data-accent-value]')).forEach(function markAccent(button) {
        button.classList.toggle('is-active', button.getAttribute('data-accent-value') === settings.accent);
      });
    }
    var maxSelect = utils.byId('set-max-drafts');
    if (maxSelect && String(settings.maxDrafts) !== maxSelect.value) {
      var found = false;
      Array.prototype.slice.call(maxSelect.options).forEach(function check(option) {
        if (option.value === String(settings.maxDrafts)) {
          found = true;
        }
      });
      if (!found) {
        var custom = document.createElement('option');
        custom.value = String(settings.maxDrafts);
        custom.textContent = settings.maxDrafts + ' 项';
        maxSelect.appendChild(custom);
      }
      maxSelect.value = String(settings.maxDrafts);
    }
    self.updateVersionLine();
  };

  SettingsLayer.prototype.updateVersionLine = function updateVersionLine() {
    var versionElement = utils.byId('app-version');
    var meta = this.dataLayer.meta || {};
    if (versionElement) {
      versionElement.textContent = 'Version ' + (meta.version || '1.0.0');
    }
  };

  SettingsLayer.prototype.open = function open() {
    if (this.opened) {
      return;
    }
    this.opened = true;
    this.shelfView.hidden = true;
    this.settingsView.hidden = false;
    this.settingsView.setAttribute('aria-hidden', 'false');
    this.syncControls(this.dataLayer.getSettings());
    this.apply(this.dataLayer.getSettings(), false);
    this.refreshCacheInfo();
    if (this.actions.onOpen) {
      this.actions.onOpen();
    }
    utils.focusWithoutScroll(utils.byId('btn-settings-back'));
  };

  SettingsLayer.prototype.close = function close() {
    if (!this.opened) {
      return;
    }
    this.opened = false;
    this.settingsView.hidden = true;
    this.settingsView.setAttribute('aria-hidden', 'true');
    this.shelfView.hidden = false;
    if (this.actions.onClose) {
      this.actions.onClose();
    }
    utils.focusWithoutScroll(utils.byId('btn-settings'));
  };

  SettingsLayer.prototype.isOpen = function isOpen() {
    return this.opened;
  };

  SettingsLayer.prototype.refreshCacheInfo = function refreshCacheInfo() {
    var self = this;
    if (this.cacheSummary) {
      this.cacheSummary.textContent = '正在读取缓存…';
    }
    this.api.getCacheInfo().then(function afterInfo(info) {
      var totalBytes = (info.bytes || 0) + (info.dataBytes || 0);
      var text = info.images + ' 张图片 · ' + utils.formatBytes(totalBytes);
      if (self.cacheSummary) {
        self.cacheSummary.textContent = text;
      }
      if (self.actions.onCacheInfo) {
        self.actions.onCacheInfo(info);
      }
    }).catch(function cacheError() {
      if (self.cacheSummary) {
        self.cacheSummary.textContent = '缓存统计不可用';
      }
    });
  };

  SettingsLayer.prototype.clearCache = function clearCache() {
    var self = this;
    this.api.clearCache().then(function afterClear(info) {
      self.refreshCacheInfo();
      self.report('未使用的图片缓存已清理', 'success');
      if (self.actions.onCacheInfo) {
        self.actions.onCacheInfo(info);
      }
    }).catch(function failed(error) {
      self.report(error && error.message ? error.message : '缓存清理失败', 'error');
    });
  };

  SettingsLayer.prototype.clearAll = function clearAll() {
    var self = this;
    if (!this.actions.confirm) {
      return;
    }
    this.actions.confirm({
      title: '清空整个中转站？',
      message: '所有中转内容和图片缓存都会被清理，这个动作无法撤销。',
      confirmLabel: '清空',
      danger: true
    }).then(function confirmed(ok) {
      if (!ok) {
        return;
      }
      return self.dataLayer.clearAll().then(function afterClear() {
        self.refreshCacheInfo();
        self.report('中转站已清空', 'success');
      });
    }).catch(function failed(error) {
      self.report(error && error.message ? error.message : '清空失败', 'error');
    });
  };

  SettingsLayer.prototype.resetSettings = function resetSettings() {
    var self = this;
    if (!this.actions.confirm) {
      return;
    }
    this.actions.confirm({
      title: '恢复默认设置？',
      message: '外观、接住方式与窗口偏好都会回到初始状态，中转内容不会被删除。',
      confirmLabel: '恢复默认',
      danger: false
    }).then(function confirmed(ok) {
      if (!ok) {
        return;
      }
      return self.dataLayer.resetSettings().then(function afterReset(result) {
        self.apply(result.settings, true);
        self.refreshCacheInfo();
        self.report('已恢复默认设置', 'success');
      });
    }).catch(function failed(error) {
      self.report(error && error.message ? error.message : '设置恢复失败', 'error');
    });
  };

  SettingsLayer.prototype.quit = function quit() {
    var self = this;
    if (!this.actions.confirm) {
      this.api.quitApp();
      return;
    }
    this.actions.confirm({
      title: '退出 FileCart？',
      message: '窗口会从屏幕角落消失，自动接住剪贴板也会暂停。',
      confirmLabel: '退出',
      danger: true
    }).then(function confirmed(ok) {
      if (ok) {
        self.api.quitApp();
      }
    });
  };

  FC.SettingsLayer = SettingsLayer;
}());
