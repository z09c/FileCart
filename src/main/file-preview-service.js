'use strict';

var fs = require('fs');
var path = require('path');
var url = require('url');
var childProcess = require('child_process');
var unzipper = require('unzipper');
var mammoth = require('mammoth');
var ExcelJS = require('exceljs');
var utils = require('./utils');

var electron = null;
try {
  electron = require('electron');
} catch (error) {
  electron = null;
}

var PDF_PAGE_LIMIT = 6;
var PDF_SCALE = 1.55;
var MAX_PDF_BYTES = 48 * 1024 * 1024;
var MAX_OFFICE_BYTES = 32 * 1024 * 1024;
var MAX_TEXT_BYTES = 512 * 1024;
var MAX_HTML_CHARS = 420000;
var MAX_SHEETS = 4;
var MAX_ROWS = 60;
var MAX_COLS = 16;
var MAX_SLIDES = 12;
var MAX_ARCHIVE_ENTRIES = 160;
var MEMORY_CACHE_LIMIT = 5;
var CONVERT_CACHE_DAYS = 7;

var OFFICE_EXT = ['doc', 'docx', 'odt', 'rtf', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp'];
var PDF_EXT = ['pdf'];
var IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'heic', 'tiff', 'ico', 'avif'];
var TEXT_EXT = ['txt', 'md', 'markdown', 'log', 'ini', 'conf', 'yml', 'yaml', 'json', 'xml', 'js', 'ts', 'jsx', 'tsx', 'css', 'scss', 'html', 'htm', 'py', 'java', 'c', 'cpp', 'h', 'rs', 'go', 'sh', 'ps1', 'sql', 'vue'];
var SHEET_EXT = ['csv', 'tsv'];
var ARCHIVE_EXT = ['zip', 'jar', 'apk', 'epub'];
var VIDEO_EXT = ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'flv', 'wmv'];
var AUDIO_EXT = ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'wma', 'aiff'];

var MIME_BY_EXT = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  webm: 'video/webm',
  avi: 'video/x-msvideo',
  flv: 'video/x-flv',
  wmv: 'video/x-ms-wmv',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  wma: 'audio/x-ms-wma',
  aiff: 'audio/aiff'
};

function isFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch (error) {
    return false;
  }
}

function isIn(list, value) {
  return list.indexOf(value) !== -1;
}

function extOf(name) {
  var match = String(name || '').match(/\.([a-z0-9]{1,10})$/i);
  return match ? match[1].toLowerCase() : '';
}

function humanSize(bytes) {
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

function decodeXml(value) {
  return String(value || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, function numeric(entity, code) {
      return String.fromCharCode(parseInt(code, 10));
    })
    .replace(/&#x([0-9a-f]+);/gi, function hex(entity, code) {
      return String.fromCharCode(parseInt(code, 16));
    })
    .replace(/&amp;/g, '&');
}

function parseDelimited(text, delimiter) {
  var rows = [];
  var row = [];
  var cell = '';
  var inQuotes = false;
  var i;
  var char;
  var next;
  var value = String(text || '').replace(/^\uFEFF/, '');
  for (i = 0; i < value.length; i += 1) {
    char = value.charAt(i);
    if (inQuotes) {
      if (char === '"') {
        next = value.charAt(i + 1);
        if (next === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') {
      cell += char;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function trimRows(rows, maxRows, maxCols) {
  var output = [];
  var totalRows = rows.length;
  var totalCols = 0;
  var i;
  var j;
  var row;
  for (i = 0; i < rows.length; i += 1) {
    totalCols = Math.max(totalCols, rows[i].length);
  }
  for (i = 0; i < Math.min(rows.length, maxRows); i += 1) {
    row = [];
    for (j = 0; j < Math.min(rows[i].length, maxCols); j += 1) {
      row.push(String(rows[i][j] == null ? '' : rows[i][j]));
    }
    output.push(row);
  }
  return {
    rows: output,
    totalRows: totalRows,
    totalCols: totalCols,
    truncated: totalRows > maxRows || totalCols > maxCols
  };
}

function FilePreviewService(options) {
  var opts = options || {};
  this.userDataDir = opts.userDataDir || process.cwd();
  this.cacheDir = path.join(this.userDataDir, 'cache', 'previews');
  this.memory = {};
  this.memoryOrder = [];
  this.mupdfPromise = null;
  this.sofficePath = undefined;
  this.loChain = Promise.resolve();
  try {
    fs.mkdirSync(this.cacheDir, { recursive: true });
  } catch (error) {
    // Cache directory is best effort.
  }
  this.pruneOldConversions();
}

FilePreviewService.prototype.pruneOldConversions = function pruneOldConversions() {
  var self = this;
  var cutoff = Date.now() - CONVERT_CACHE_DAYS * 24 * 60 * 60 * 1000;
  try {
    fs.readdirSync(this.cacheDir).forEach(function prune(name) {
      var target = path.join(self.cacheDir, name);
      try {
        var stat = fs.statSync(target);
        if (stat.isFile() && stat.mtimeMs < cutoff) {
          fs.unlinkSync(target);
        }
      } catch (error) {
        // Ignore a cache entry that disappeared.
      }
    });
  } catch (error) {
    // Ignore cache read failures.
  }
};

FilePreviewService.prototype.getSoffice = function getSoffice() {
  var candidates;
  var dirs;
  var i;
  var j;
  var candidate;
  if (this.sofficePath !== undefined) {
    return this.sofficePath;
  }
  candidates = [
    process.env.FILECART_SOFFICE,
    'C://Program Files\\LibreOffice\\program\\soffice.exe',
    'C://Program Files (x86)\\LibreOffice\\program\\soffice.exe',
    '/usr/bin/soffice',
    '/usr/local/bin/soffice',
    '/Applications/LibreOffice.app/Contents/MacOS/soffice'
  ];
  for (i = 0; i < candidates.length; i += 1) {
    candidate = candidates[i];
    if (candidate && isFile(candidate)) {
      this.sofficePath = candidate;
      return candidate;
    }
  }
  dirs = String(process.env.PATH || '').split(path.delimiter);
  for (i = 0; i < dirs.length; i += 1) {
    if (!dirs[i]) {
      continue;
    }
    for (j = 0; j < 2; j += 1) {
      candidate = path.join(dirs[i], j === 0 ? 'soffice.exe' : 'soffice');
      if (isFile(candidate)) {
        this.sofficePath = candidate;
        return candidate;
      }
    }
  }
  this.sofficePath = '';
  return '';
};

FilePreviewService.prototype.loadMupdf = function loadMupdf() {
  var candidates;
  var entry;
  var i;
  if (!this.mupdfPromise) {
    candidates = [];
    if (process.resourcesPath) {
      candidates.push(path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'mupdf', 'dist', 'mupdf.js'));
    }
    candidates.push(path.join(__dirname, '..', '..', 'node_modules', 'mupdf', 'dist', 'mupdf.js'));
    entry = '';
    for (i = 0; i < candidates.length; i += 1) {
      if (isFile(candidates[i])) {
        entry = candidates[i];
        break;
      }
    }
    if (!entry) {
      return Promise.reject(new Error('MuPDF 运行时不可用'));
    }
    this.mupdfPromise = import(url.pathToFileURL(entry).href);
  }
  return this.mupdfPromise;
};

FilePreviewService.prototype.remember = function remember(key, payload) {
  var index = this.memoryOrder.indexOf(key);
  if (index !== -1) {
    this.memoryOrder.splice(index, 1);
  }
  this.memory[key] = payload;
  this.memoryOrder.push(key);
  while (this.memoryOrder.length > MEMORY_CACHE_LIMIT) {
    delete this.memory[this.memoryOrder.shift()];
  }
};

FilePreviewService.prototype.getPreview = function getPreview(record) {
  var self = this;
  var file;
  var stat;
  var ext;
  var key;
  if (!record || record.kind !== 'file' || !record.file) {
    return Promise.resolve(this.unsupported('不是可预览的文件'));
  }
  file = record.file;
  if (!file.path || !isFile(file.path)) {
    return Promise.resolve({
      type: 'missing',
      note: '原始文件已被移动或删除',
      path: file.path || ''
    });
  }
  try {
    stat = fs.statSync(file.path);
  } catch (error) {
    return Promise.resolve({ type: 'missing', note: '无法读取原始文件', path: file.path });
  }
  ext = String(file.ext || extOf(file.name || file.path)).toLowerCase();
  key = record.id + ':' + stat.size + ':' + Math.round(stat.mtimeMs) + ':' + ext;
  if (this.memory[key]) {
    return Promise.resolve(this.memory[key]);
  }
  return this.buildPreview(record, stat, ext).then(function afterBuild(payload) {
    self.remember(key, payload);
    return payload;
  }).catch(function previewFailed(error) {
    return self.unsupported(error && error.message ? error.message : '预览生成失败');
  });
};

FilePreviewService.prototype.buildPreview = function buildPreview(record, stat, ext) {
  var self = this;
  var filePath = record.file.path;
  var needsOffice = isIn(OFFICE_EXT, ext) && ext !== 'csv';
  if (stat.size > MAX_PDF_BYTES && (ext === 'pdf' || needsOffice)) {
    return Promise.resolve(this.unsupported('文件较大（' + humanSize(stat.size) + '），建议用默认应用打开'));
  }
  if (needsOffice && stat.size > MAX_OFFICE_BYTES) {
    return Promise.resolve(this.unsupported('Office 文件较大，建议用默认应用打开'));
  }
  if (needsOffice) {
    return this.ensureOfficePdf(filePath, ext, stat).then(function afterConvert(pdfPath) {
      if (pdfPath) {
        return self.renderPdf(pdfPath, 'LibreOffice');
      }
      return self.buildNative(record, ext, stat);
    });
  }
  return this.buildNative(record, ext, stat);
};

FilePreviewService.prototype.buildNative = function buildNative(record, ext, stat) {
  var filePath = record.file.path;
  if (isIn(PDF_EXT, ext)) {
    return this.renderPdf(filePath, 'MuPDF');
  }
  if (ext === 'docx') {
    return this.renderDocx(filePath);
  }
  if (ext === 'xlsx') {
    return this.renderXlsx(filePath);
  }
  if (ext === 'pptx') {
    return this.renderPptx(filePath);
  }
  if (isIn(SHEET_EXT, ext)) {
    return this.renderCsv(filePath, ext);
  }
  if (isIn(ARCHIVE_EXT, ext)) {
    return this.renderArchive(filePath, ext);
  }
  if (isIn(IMAGE_EXT, ext)) {
    return Promise.resolve(this.renderImage(filePath, record));
  }
  if (isIn(VIDEO_EXT, ext) || isIn(AUDIO_EXT, ext)) {
    return Promise.resolve(this.renderMedia(record, ext));
  }
  if (isIn(TEXT_EXT, ext)) {
    return Promise.resolve(this.renderText(record, filePath, stat));
  }
  return Promise.resolve(this.unsupported('此格式暂不支持内嵌预览', ext));
};

FilePreviewService.prototype.ensureOfficePdf = function ensureOfficePdf(filePath, ext, stat) {
  var self = this;
  var soffice = this.getSoffice();
  var key;
  var cached;
  var job;
  if (!soffice) {
    return Promise.resolve(null);
  }
  key = utils.hashText(filePath + ':' + stat.size + ':' + Math.round(stat.mtimeMs) + ':' + ext);
  cached = path.join(this.cacheDir, key + '.pdf');
  if (isFile(cached)) {
    return Promise.resolve(cached);
  }
  job = function runJob() {
    return self.runSoffice(soffice, filePath, cached, key);
  };
  this.loChain = this.loChain.then(job, job);
  return this.loChain.then(function converted(pdfPath) {
    return pdfPath || null;
  }, function failed() {
    return null;
  });
};

FilePreviewService.prototype.runSoffice = function runSoffice(soffice, filePath, cached, key) {
  var self = this;
  var outDir = path.join(this.cacheDir, 'tmp-' + key);
  var profileDir = path.join(this.cacheDir, 'lo-profile');
  return new Promise(function executor(resolve) {
    var args;
    try {
      fs.mkdirSync(outDir, { recursive: true });
      fs.mkdirSync(profileDir, { recursive: true });
    } catch (error) {
      resolve(null);
      return;
    }
    args = [
      '--headless',
      '--norestore',
      '--nolockcheck',
      '--nodefault',
      '--nofirststartwizard',
      '-env:UserInstallation=' + url.pathToFileURL(profileDir).href,
      '--convert-to',
      'pdf',
      '--outdir',
      outDir,
      filePath
    ];
    childProcess.execFile(soffice, args, {
      timeout: 45000,
      windowsHide: true
    }, function onConvert(error) {
      var output = null;
      var entries;
      var i;
      if (!error) {
        try {
          entries = fs.readdirSync(outDir);
          for (i = 0; i < entries.length; i += 1) {
            if (/\.pdf$/i.test(entries[i])) {
              output = path.join(outDir, entries[i]);
              break;
            }
          }
          if (output && isFile(output)) {
            fs.copyFileSync(output, cached);
          } else {
            output = null;
          }
        } catch (readError) {
          output = null;
        }
      }
      try {
        fs.rmSync(outDir, { recursive: true, force: true });
      } catch (cleanupError) {
        // Ignore temporary directory cleanup failures.
      }
      resolve(output && isFile(cached) ? cached : null);
    });
  });
};

FilePreviewService.prototype.renderPdf = function renderPdf(pdfPath, converter) {
  var self = this;
  var stat;
  try {
    stat = fs.statSync(pdfPath);
  } catch (error) {
    return Promise.resolve(this.unsupported('PDF 文件无法读取'));
  }
  if (stat.size > MAX_PDF_BYTES) {
    return Promise.resolve(this.unsupported('PDF 文件较大，建议用默认应用打开'));
  }
  return this.loadMupdf().then(function renderWithMupdf(mupdf) {
    var buffer = fs.readFileSync(pdfPath);
    var doc = mupdf.Document.openDocument(buffer, 'application/pdf');
    var pageCount;
    var limit;
    var pages = [];
    var i;
    var page;
    var pixmap;
    var png;
    var width;
    if (typeof doc.needsPassword === 'function' && doc.needsPassword()) {
      return self.unsupported('PDF 已加密，暂时无法预览');
    }
    pageCount = doc.countPages();
    limit = Math.min(pageCount, PDF_PAGE_LIMIT);
    for (i = 0; i < limit; i += 1) {
      page = doc.loadPage(i);
      pixmap = page.toPixmap(
        mupdf.Matrix.scale(PDF_SCALE, PDF_SCALE),
        mupdf.ColorSpace.DeviceRGB,
        false,
        true
      );
      width = pixmap.getWidth();
      png = Buffer.from(pixmap.asPNG());
      pages.push({
        index: i + 1,
        width: width,
        height: pixmap.getHeight(),
        dataUrl: 'data:image/png;base64,' + png.toString('base64')
      });
    }
    return {
      type: 'pdf',
      pages: pages,
      pageCount: pageCount,
      rendered: limit,
      truncated: pageCount > limit,
      converter: converter || 'MuPDF',
      note: pageCount > limit ? '共 ' + pageCount + ' 页，预览前 ' + limit + ' 页' : '共 ' + pageCount + ' 页'
    };
  }).catch(function mupdfFailed(error) {
    return self.unsupported('PDF 渲染失败：' + (error && error.message ? error.message : '未知错误'));
  });
};

FilePreviewService.prototype.renderDocx = function renderDocx(filePath) {
  var self = this;
  return mammoth.convertToHtml({ path: filePath }).then(function afterConvert(result) {
    var html = result && result.value ? result.value : '';
    return readZipThumbnail(filePath).then(function withThumb(thumbnail) {
      if (html.length > MAX_HTML_CHARS) {
        return mammoth.extractRawText({ path: filePath }).then(function afterText(textResult) {
          return {
            type: 'text',
            text: String(textResult && textResult.value ? textResult.value : ''),
            converter: '内置解析',
            thumbnail: thumbnail,
            note: '文档较大，已切换为纯文本预览'
          };
        });
      }
      if (!html) {
        return self.unsupported('文档中没有可显示的内容');
      }
      return {
        type: 'html',
        html: html,
        thumbnail: thumbnail,
        converter: '内置解析',
        note: 'DOCX · 内置排版预览'
      };
    });
  });
};

FilePreviewService.prototype.renderXlsx = function renderXlsx(filePath) {
  var self = this;
  var workbook = new ExcelJS.Workbook();
  return workbook.xlsx.readFile(filePath).then(function afterRead() {
    var sheets = [];
    var truncated = false;
    workbook.eachSheet(function eachSheet(worksheet) {
      var rows = [];
      var rowCount;
      var colCount;
      var r;
      var c;
      var row;
      var cell;
      var text;
      var limitRows;
      var limitCols;
      if (sheets.length >= MAX_SHEETS) {
        truncated = true;
        return;
      }
      rowCount = worksheet.rowCount || 0;
      colCount = worksheet.columnCount || 0;
      limitRows = Math.min(rowCount, MAX_ROWS);
      limitCols = Math.min(colCount, MAX_COLS);
      for (r = 1; r <= limitRows; r += 1) {
        row = [];
        for (c = 1; c <= limitCols; c += 1) {
          cell = worksheet.getRow(r).getCell(c);
          text = cell && typeof cell.text === 'string' ? cell.text : '';
          if (!text && cell && cell.value != null) {
            if (typeof cell.value === 'object' && cell.value.text) {
              text = String(cell.value.text);
            } else {
              text = String(cell.value);
            }
          }
          row.push(text);
        }
        rows.push(row);
      }
      if (rowCount > limitRows || colCount > limitCols) {
        truncated = true;
      }
      if (rows.length) {
        sheets.push({
          name: worksheet.name || ('Sheet' + (sheets.length + 1)),
          rows: rows,
          totalRows: rowCount,
          totalCols: colCount,
          truncated: rowCount > limitRows || colCount > limitCols
        });
      }
    });
    if (!sheets.length) {
      return self.unsupported('工作簿中没有可显示的数据');
    }
    return {
      type: 'sheet',
      sheets: sheets,
      converter: '内置解析',
      truncated: truncated,
      note: truncated ? '仅显示前 ' + MAX_ROWS + ' 行、' + MAX_COLS + ' 列' : '表格预览'
    };
  });
};

FilePreviewService.prototype.renderCsv = function renderCsv(filePath, ext) {
  var text;
  var rows;
  var trimmed;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    return Promise.resolve(this.unsupported('CSV 文件无法读取'));
  }
  rows = parseDelimited(text, ext === 'tsv' ? '\t' : ',');
  trimmed = trimRows(rows, 80, MAX_COLS);
  return Promise.resolve({
    type: 'sheet',
    sheets: [{
      name: path.basename(filePath),
      rows: trimmed.rows,
      totalRows: trimmed.totalRows,
      totalCols: trimmed.totalCols,
      truncated: trimmed.truncated
    }],
    converter: '内置解析',
    truncated: trimmed.truncated,
    note: trimmed.truncated ? '仅显示前 80 行、' + MAX_COLS + ' 列' : '表格预览'
  });
};

function thumbnailDataUrl(entry) {
  if (!entry) {
    return Promise.resolve('');
  }
  return entry.buffer().then(function encode(buffer) {
    var mime = /\.png$/i.test(entry.path) ? 'image/png' : 'image/jpeg';
    return 'data:' + mime + ';base64,' + buffer.toString('base64');
  }).catch(function thumbnailFailed() {
    return '';
  });
}

function readZipThumbnail(filePath) {
  return unzipper.Open.file(filePath).then(function afterOpen(directory) {
    var entry = directory.files.filter(function isThumb(item) {
      return /^docProps\/thumbnail\.(jpe?g|png)$/i.test(item.path);
    })[0];
    return thumbnailDataUrl(entry);
  }).catch(function thumbnailMissing() {
    return '';
  });
}

FilePreviewService.prototype.renderPptx = function renderPptx(filePath) {
  var self = this;
  return unzipper.Open.file(filePath).then(function afterOpen(directory) {
    var slideEntries = directory.files.filter(function isSlide(entry) {
      return /^ppt\/slides\/slide\d+\.xml$/i.test(entry.path);
    });
    var thumbEntry = directory.files.filter(function isThumb(entry) {
      return /^docProps\/thumbnail\.(jpe?g|png)$/i.test(entry.path);
    })[0];
    var total = slideEntries.length;
    var selected;
    var jobs;
    if (!total) {
      return self.unsupported('演示文稿中没有可显示的幻灯片');
    }
    slideEntries.sort(function byNumber(a, b) {
      var na = parseInt((a.path.match(/(\d+)\.xml$/) || [0, 0])[1], 10);
      var nb = parseInt((b.path.match(/(\d+)\.xml$/) || [0, 0])[1], 10);
      return na - nb;
    });
    selected = slideEntries.slice(0, MAX_SLIDES);
    jobs = selected.map(function readSlide(entry, index) {
      return entry.buffer().then(function parseSlide(buffer) {
        var xml = buffer.toString('utf8');
        var shapes = xml.match(/<p:sp\b[\s\S]*?<\/p:sp>/g) || [];
        var paragraphs = xml.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/g) || [];
        var lines = [];
        var blocks = shapes.length ? shapes : paragraphs;
        blocks.forEach(function parseShape(block) {
          var texts = block.match(/<a:t>([\s\S]*?)<\/a:t>/g) || [];
          var line = texts.map(function textOf(item) {
            return decodeXml(item.replace(/^<a:t>/, '').replace(/<\/a:t>$/, ''));
          }).join('').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
          if (line) {
            lines.push(line.slice(0, 160));
          }
        });
        return {
          index: index + 1,
          title: lines[0] || ('第 ' + (index + 1) + ' 页'),
          lines: lines.slice(1, 9)
        };
      });
    });
    return Promise.all(jobs).then(function afterSlides(slides) {
      return thumbnailDataUrl(thumbEntry).then(function withThumb(thumbnail) {
        return {
          type: 'slides',
          slides: slides,
          total: total,
          truncated: total > MAX_SLIDES,
          thumbnail: thumbnail,
          converter: '内置解析',
          note: total > MAX_SLIDES ? '共 ' + total + ' 页，预览前 ' + MAX_SLIDES + ' 页' : '共 ' + total + ' 页'
        };
      });
    });
  });
};

FilePreviewService.prototype.renderArchive = function renderArchive(filePath, ext) {
  var self = this;
  return unzipper.Open.file(filePath).then(function afterOpen(directory) {
    var total = directory.files.length;
    var entries = directory.files.slice(0, MAX_ARCHIVE_ENTRIES).map(function mapEntry(entry) {
      var isDir = entry.type === 'Directory' || /\/$/.test(entry.path);
      return {
        name: entry.path,
        dir: isDir,
        size: isDir ? 0 : (entry.uncompressedSize || 0)
      };
    });
    entries.sort(function sortEntries(a, b) {
      if (a.dir !== b.dir) {
        return a.dir ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
    return {
      type: 'archive',
      entries: entries,
      total: total,
      truncated: total > MAX_ARCHIVE_ENTRIES,
      converter: ext.toUpperCase(),
      note: total > MAX_ARCHIVE_ENTRIES ? '共 ' + total + ' 项，显示前 ' + MAX_ARCHIVE_ENTRIES + ' 项' : '共 ' + total + ' 项'
    };
  }).catch(function archiveFailed() {
    return self.unsupported('压缩包无法读取');
  });
};

FilePreviewService.prototype.renderImage = function renderImage(filePath, record) {
  var nativeImage = electron && electron.nativeImage ? electron.nativeImage : null;
  var image;
  var size;
  var resized;
  if (!nativeImage) {
    return this.unsupported('图片预览不可用');
  }
  image = nativeImage.createFromPath(filePath);
  if (!image || image.isEmpty()) {
    return this.unsupported('图片无法解码');
  }
  size = image.getSize();
  if (size.width > 1600 || size.height > 1600) {
    resized = image.resize({
      width: size.width >= size.height ? 1600 : Math.round(size.width * 1600 / size.height),
      height: size.height > size.width ? 1600 : Math.round(size.height * 1600 / size.width)
    });
    image = resized;
    size = image.getSize();
  }
  return {
    type: 'image',
    dataUrl: image.toDataURL(),
    width: size.width,
    height: size.height,
    converter: '原生图像',
    note: record.file.name + ' · ' + humanSize(record.file.size)
  };
};

FilePreviewService.prototype.renderMedia = function renderMedia(record, ext) {
  var isVideo = isIn(VIDEO_EXT, ext);
  return {
    type: 'media',
    mediaKind: isVideo ? 'video' : 'audio',
    mediaUrl: 'filecart-media://' + record.id,
    mime: MIME_BY_EXT[ext] || (isVideo ? 'video/mp4' : 'audio/mpeg'),
    ext: ext.toUpperCase(),
    note: isVideo ? '内嵌播放；若编码不受支持，请用默认应用打开' : '内嵌播放；若格式不受支持，请用默认应用打开'
  };
};

FilePreviewService.prototype.renderText = function renderText(record, filePath, stat) {
  var text = '';
  var truncated = false;
  if (record.file && record.file.previewText) {
    text = record.file.previewText;
  }
  if (!text) {
    try {
      text = fs.readFileSync(filePath, 'utf8');
    } catch (error) {
      text = '';
    }
  }
  if (text.length > MAX_TEXT_BYTES) {
    text = text.slice(0, MAX_TEXT_BYTES);
    truncated = true;
  }
  return {
    type: 'text',
    text: text.replace(/\u0000/g, ''),
    truncated: truncated || stat.size > MAX_TEXT_BYTES,
    converter: '文本',
    note: (truncated || stat.size > MAX_TEXT_BYTES) ? '文件较大，仅显示前 512 KB' : '文本预览'
  };
};

FilePreviewService.prototype.unsupported = function unsupported(reason, ext) {
  return {
    type: 'unsupported',
    reason: reason || '此格式暂不支持内嵌预览',
    ext: ext || '',
    note: '可用系统默认应用打开'
  };
};

FilePreviewService.prototype.clearCache = function clearCache() {
  this.memory = {};
  this.memoryOrder = [];
  try {
    fs.rmSync(this.cacheDir, { recursive: true, force: true });
    fs.mkdirSync(this.cacheDir, { recursive: true });
  } catch (error) {
    // Ignore cache cleanup failures.
  }
};

module.exports = {
  FilePreviewService: FilePreviewService,
  OFFICE_EXT: OFFICE_EXT,
  MIME_BY_EXT: MIME_BY_EXT
};
