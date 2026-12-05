'use strict';

(function bootstrapUtils() {
  var FC = window.FC = window.FC || {};

  function byId(id) {
    return document.getElementById(id);
  }

  function makeElement(tagName, className, text) {
    var element = document.createElement(tagName);
    if (className) {
      element.className = className;
    }
    if (typeof text === 'string') {
      element.textContent = text;
    }
    return element;
  }

  function iconElement(name, className) {
    var element = document.createElement('i');
    element.className = 'sym sym--' + (name || 'file') + (className ? ' ' + className : '');
    element.setAttribute('aria-hidden', 'true');
    return element;
  }

  function on(element, eventName, handler, options) {
    if (!element) {
      return function noop() {};
    }
    element.addEventListener(eventName, handler, options || false);
    return function off() {
      element.removeEventListener(eventName, handler, options || false);
    };
  }

  function clear(element) {
    if (!element) {
      return;
    }
    while (element.firstChild) {
      element.removeChild(element.firstChild);
    }
  }

  function show(element, visible) {
    if (!element) {
      return;
    }
    element.hidden = !visible;
  }

  function toggleClass(element, className, enabled) {
    if (!element) {
      return;
    }
    if (enabled) {
      element.classList.add(className);
    } else {
      element.classList.remove(className);
    }
  }

  function closestByClass(element, className) {
    var node = element;
    while (node && node !== document) {
      if (node.classList && node.classList.contains(className)) {
        return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function clamp(value, min, max) {
    if (value < min) {
      return min;
    }
    if (value > max) {
      return max;
    }
    return value;
  }

  function pad2(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function formatTime(timestamp) {
    var date = new Date(timestamp);
    return pad2(date.getHours()) + ':' + pad2(date.getMinutes());
  }

  function formatDateTime(timestamp) {
    var date = new Date(timestamp);
    return date.getFullYear() + '年' + (date.getMonth() + 1) + '月' + date.getDate() + '日 ' +
      pad2(date.getHours()) + ':' + pad2(date.getMinutes());
  }

  function formatRelative(timestamp) {
    var diff = Date.now() - Number(timestamp || 0);
    var minute = 60 * 1000;
    var hour = 60 * minute;
    var day = 24 * hour;
    if (diff < 0) {
      return '刚刚';
    }
    if (diff < minute) {
      return '刚刚';
    }
    if (diff < hour) {
      return Math.floor(diff / minute) + ' 分钟前';
    }
    if (diff < day) {
      return Math.floor(diff / hour) + ' 小时前';
    }
    if (diff < 7 * day) {
      return Math.floor(diff / day) + ' 天前';
    }
    return (new Date(timestamp).getMonth() + 1) + '月' + new Date(timestamp).getDate() + '日';
  }

  function formatBytes(bytes) {
    var size = Number(bytes) || 0;
    if (size < 1024) {
      return size + ' B';
    }
    if (size < 1024 * 1024) {
      return (size / 1024).toFixed(1) + ' KB';
    }
    if (size < 1024 * 1024 * 1024) {
      return (size / (1024 * 1024)).toFixed(1) + ' MB';
    }
    return (size / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  }

  function formatCount(number) {
    if (number > 999) {
      return '999+';
    }
    return String(number);
  }

  function debounce(fn, wait) {
    var timer = null;
    return function debounced() {
      var context = this;
      var args = arguments;
      if (timer) {
        clearTimeout(timer);
      }
      timer = setTimeout(function run() {
        timer = null;
        fn.apply(context, args);
      }, wait);
    };
  }

  function rafThrottle(fn) {
    var frame = null;
    var lastArgs = null;
    return function throttled() {
      lastArgs = arguments;
      if (frame !== null) {
        return;
      }
      frame = window.requestAnimationFrame(function run() {
        frame = null;
        fn.apply(null, lastArgs);
      });
    };
  }

  function isEditableTarget(target) {
    var tag = target && target.tagName ? target.tagName.toLowerCase() : '';
    return tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable);
  }

  function textPreview(value, max) {
    var text = String(value == null ? '' : value).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    if (text.length <= max) {
      return text;
    }
    return text.slice(0, max - 1) + '\u2026';
  }

  function setCssVariable(element, name, value) {
    if (element && element.style && element.style.setProperty) {
      element.style.setProperty(name, value);
    }
  }

  function getDomain(url) {
    return FC.ContentAlgorithms.hostnameOf(url) || '链接';
  }

  function shortLinkPath(url) {
    var match = String(url || '').match(/^https?:\/\/[^/?#]+([^?#]*)/i);
    var path = match && match[1] ? match[1] : '';
    if (!path || path === '/') {
      return '网页链接 · 点击预览';
    }
    if (path.length > 58) {
      path = path.slice(0, 57) + '\u2026';
    }
    return path;
  }

  function contrastInk(color) {
    var value = String(color || '').replace(/\s+/g, '');
    var hex = value;
    var r;
    var g;
    var b;
    if (/^#[0-9a-f]{3,4}$/i.test(value)) {
      hex = '#' + value.charAt(1) + value.charAt(1) + value.charAt(2) + value.charAt(2) + value.charAt(3) + value.charAt(3);
    } else if (!/^#[0-9a-f]{6}$/i.test(value)) {
      return '#ffffff';
    }
    r = parseInt(hex.slice(1, 3), 16);
    g = parseInt(hex.slice(3, 5), 16);
    b = parseInt(hex.slice(5, 7), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 158 ? 'rgba(24,30,45,.8)' : '#ffffff';
  }

  function focusWithoutScroll(element) {
    if (!element) {
      return;
    }
    try {
      element.focus({ preventScroll: true });
    } catch (error) {
      element.focus();
    }
  }

  FC.utils = {
    byId: byId,
    make: makeElement,
    icon: iconElement,
    on: on,
    clear: clear,
    show: show,
    toggleClass: toggleClass,
    closestByClass: closestByClass,
    clamp: clamp,
    formatTime: formatTime,
    formatDateTime: formatDateTime,
    formatRelative: formatRelative,
    formatBytes: formatBytes,
    formatCount: formatCount,
    debounce: debounce,
    rafThrottle: rafThrottle,
    isEditableTarget: isEditableTarget,
    textPreview: textPreview,
    setCssVariable: setCssVariable,
    getDomain: getDomain,
    shortLinkPath: shortLinkPath,
    contrastInk: contrastInk,
    focusWithoutScroll: focusWithoutScroll
  };
}());
