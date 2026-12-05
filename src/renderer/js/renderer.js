'use strict';

(function bootFileCart() {
  var FC = window.FC = window.FC || {};

  function start() {
    var errorBox = document.getElementById('boot-error');
    var errorMessage = document.getElementById('boot-error-message');
    if (!window.electronAPI) {
      if (errorBox) {
        errorBox.hidden = false;
      }
      if (errorMessage) {
        errorMessage.textContent = '安全桥接未加载：请通过 Electron 启动 FileCart。';
      }
      return;
    }
    try {
      FC.app = new FC.UiLayer(window.electronAPI);
      FC.app.start();
    } catch (error) {
      if (errorBox) {
        errorBox.hidden = false;
      }
      if (errorMessage) {
        errorMessage.textContent = error && error.stack ? error.stack : String(error);
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
}());
