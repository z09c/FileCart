/**
 * FileCart shared content algorithm.
 * UMD wrapper so the exact same ES5 classifier runs in the main process
 * and in the sandboxed renderer.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FC = root.FC || {};
    root.FC.ContentAlgorithms = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var URL_PATTERN = /^(https?:\/\/)([^\s/$.?#].[^\s]*)$/i;
  var WWW_PATTERN = /^www\.[^\s]+\.[^\s]{2,}$/i;
  var EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var COLOR_PATTERN = /^(#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\([^)]{3,60}\)|hsla?\([^)]{3,60}\))$/i;
  var WIN_PATH_PATTERN = /^[a-zA-Z]:[\\/][^<>|?*\r\n]+$/;
  var UNC_PATH_PATTERN = /^\\\\[^\\/\r\n]+[\\/][^<>|?*\r\n]+$/;
  var UNIX_PATH_PATTERN = /^\/(?:[^/\0]+\/)*[^/\0]+$/;
  var COMMAND_PATTERN = /^(?:git|npm|pnpm|yarn|npx|node|python|pip|cargo|docker|kubectl|cd|ls|dir|curl|wget|ssh|powershell|pwsh)\s+[^\r\n]+$/i;
  var CODE_HINTS = [
    /(?:^|\n)\s*(?:function|var|let|const|class|import|export|def|public|private|if|for|while)\b/,
    /(?:=>|===|!==|&&|\|\||<\/?[a-z][\w-]*(?:\s|>))/i,
    /(?:^|\n)\s*[{}[\]]\s*(?:\n|$)/,
    /;\s*(?:\n|$)/,
    /(?:SELECT|INSERT|UPDATE|DELETE|CREATE TABLE)\s+/i
  ];

  function normalizeNewlines(text) {
    return String(text == null ? '' : text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }

  function trimSafe(text) {
    var value = normalizeNewlines(text);
    return value.replace(/^\s+|\s+$/g, '');
  }

  function truncate(value, max) {
    var text = String(value == null ? '' : value);
    if (text.length <= max) {
      return text;
    }
    return text.slice(0, max - 1) + '\u2026';
  }

  function safeJson(value) {
    var first = value.charAt(0);
    var last = value.charAt(value.length - 1);
    if (!((first === '{' && last === '}') || (first === '[' && last === ']'))) {
      return false;
    }
    try {
      JSON.parse(value);
      return true;
    } catch (error) {
      return false;
    }
  }

  function isUrl(value) {
    return URL_PATTERN.test(value) || WWW_PATTERN.test(value);
  }

  function looksLikeCode(value) {
    var i;
    if (value.indexOf('\n') === -1) {
      return safeJson(value) || COMMAND_PATTERN.test(value);
    }
    if (safeJson(value)) {
      return true;
    }
    for (i = 0; i < CODE_HINTS.length; i += 1) {
      if (CODE_HINTS[i].test(value)) {
        return true;
      }
    }
    return false;
  }

  function classifyText(text) {
    var value = trimSafe(text);
    if (!value) {
      return 'text';
    }
    if (isUrl(value)) {
      return 'link';
    }
    if (EMAIL_PATTERN.test(value)) {
      return 'email';
    }
    if (COLOR_PATTERN.test(value)) {
      return 'color';
    }
    if (WIN_PATH_PATTERN.test(value) || UNC_PATH_PATTERN.test(value) || (UNIX_PATH_PATTERN.test(value) && /\.[a-z0-9]{1,8}$/i.test(value))) {
      return 'path';
    }
    if (COMMAND_PATTERN.test(value)) {
      return 'command';
    }
    if (looksLikeCode(value)) {
      return 'code';
    }
    return 'text';
  }

  function urlOf(text) {
    var value = trimSafe(text);
    if (URL_PATTERN.test(value)) {
      return value;
    }
    if (WWW_PATTERN.test(value)) {
      return 'https://' + value;
    }
    return '';
  }

  function hostnameOf(url) {
    var match = String(url || '').match(/^https?:\/\/([^/?#]+)/i);
    if (!match) {
      return '';
    }
    return match[1].replace(/^www\./i, '');
  }

  function fileNameOf(filePath) {
    var parts = String(filePath || '').split(/[\\/]/);
    var name = parts[parts.length - 1] || '';
    return name || '本地文件';
  }

  function firstMeaningfulLine(text) {
    var lines = normalizeNewlines(text).split('\n');
    var i;
    var line;
    for (i = 0; i < lines.length; i += 1) {
      line = lines[i].replace(/^\s+|\s+$/g, '');
      if (line) {
        return line;
      }
    }
    return '';
  }

  function makeTitle(kind, text, extra) {
    var value = String(text == null ? '' : text);
    var trimmed = trimSafe(value);
    var url;
    if (extra && extra.fileName) {
      return truncate(extra.fileName, 72);
    }
    if (kind === 'image') {
      return '剪贴板图片';
    }
    if (kind === 'link') {
      url = urlOf(trimmed);
      return hostnameOf(url) || truncate(trimmed, 72);
    }
    if (kind === 'email') {
      return truncate(trimmed, 72);
    }
    if (kind === 'color') {
      return '颜色 ' + truncate(trimmed, 28);
    }
    if (kind === 'path') {
      return fileNameOf(trimmed);
    }
    if (kind === 'command') {
      return truncate(firstMeaningfulLine(trimmed), 58);
    }
    if (kind === 'code') {
      return truncate(firstMeaningfulLine(trimmed).replace(/^[/#*]+\s*/, ''), 58) || '代码片段';
    }
    return truncate(firstMeaningfulLine(trimmed), 58) || '未命名内容';
  }

  function makeSummary(text, max) {
    var limit = max || 240;
    var value = String(text == null ? '' : text);
    var compact = value.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    return truncate(compact, limit);
  }

  function lineCount(text) {
    if (!text) {
      return 0;
    }
    return normalizeNewlines(text).split('\n').length;
  }

  function charCount(text) {
    return String(text == null ? '' : text).length;
  }

  function kindLabel(kind) {
    var labels = {
      text: '文本',
      link: '链接',
      image: '图片',
      file: '文件',
      code: '代码',
      color: '颜色',
      email: '邮箱',
      path: '路径',
      command: '命令'
    };
    return labels[kind] || '文本';
  }

  function kindIcon(kind) {
    var icons = {
      text: 'text',
      link: 'link',
      image: 'image',
      file: 'file',
      code: 'code',
      color: 'color',
      email: 'mail',
      path: 'folder',
      command: 'terminal'
    };
    return icons[kind] || 'text';
  }

  function fileExtension(name) {
    var match = String(name || '').match(/\.([a-z0-9]{1,10})$/i);
    return match ? match[1].toLowerCase() : '';
  }

  function isImageFileName(name) {
    var extension = fileExtension(name);
    return ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].indexOf(extension) !== -1;
  }

  function isTextFileName(name, mime) {
    var extension = fileExtension(name);
    var textExtensions = ['txt', 'md', 'markdown', 'json', 'js', 'ts', 'css', 'html', 'xml', 'yml', 'yaml', 'log', 'csv', 'ini', 'conf', 'sh', 'ps1', 'java', 'py', 'rb', 'go', 'rs', 'c', 'h', 'cpp'];
    if (textExtensions.indexOf(extension) !== -1) {
      return true;
    }
    if (!mime) {
      return false;
    }
    return mime.indexOf('text/') === 0 || mime === 'application/json' || mime === 'application/xml';
  }

  return {
    normalizeNewlines: normalizeNewlines,
    trimSafe: trimSafe,
    truncate: truncate,
    classifyText: classifyText,
    isUrl: isUrl,
    urlOf: urlOf,
    hostnameOf: hostnameOf,
    fileNameOf: fileNameOf,
    makeTitle: makeTitle,
    makeSummary: makeSummary,
    lineCount: lineCount,
    charCount: charCount,
    kindLabel: kindLabel,
    kindIcon: kindIcon,
    fileExtension: fileExtension,
    isImageFileName: isImageFileName,
    isTextFileName: isTextFileName
  };
}));
