'use strict';

var fs = require('fs');
var path = require('path');
var stream = require('stream');
var electron = require('electron');
var protocol = electron.protocol;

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

function extOf(name) {
  var match = String(name || '').match(/\.([a-z0-9]{1,10})$/i);
  return match ? match[1].toLowerCase() : '';
}

function notFound() {
  return new Response('Not Found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

function badRange(size) {
  return new Response('Range Not Satisfiable', {
    status: 416,
    headers: {
      'Content-Range': 'bytes */' + size,
      'Content-Type': 'text/plain; charset=utf-8'
    }
  });
}

function parseRange(header, size) {
  var match = String(header || '').match(/^bytes=(\d*)-(\d*)$/);
  var start;
  var end;
  if (!match) {
    return null;
  }
  if (!match[1] && !match[2]) {
    return null;
  }
  if (!match[1]) {
    end = size - 1;
    start = Math.max(0, size - parseInt(match[2], 10));
  } else {
    start = parseInt(match[1], 10);
    end = match[2] ? parseInt(match[2], 10) : size - 1;
  }
  if (!isFinite(start) || !isFinite(end) || start < 0 || end < start || start >= size) {
    return false;
  }
  end = Math.min(end, size - 1);
  return { start: start, end: end };
}

function registerMediaProtocol(store) {
  protocol.handle('filecart-media', function handleMedia(request) {
    var id;
    var record;
    var filePath;
    var stat;
    var ext;
    var type;
    var rangeHeader;
    var range;
    var headers;
    try {
      id = new URL(request.url).hostname;
    } catch (error) {
      return notFound();
    }
    record = store.getById(id);
    if (!record || record.kind !== 'file' || !record.file || !record.file.path) {
      return notFound();
    }
    filePath = record.file.path;
    try {
      stat = fs.statSync(filePath);
    } catch (error) {
      return notFound();
    }
    if (!stat.isFile()) {
      return notFound();
    }
    ext = String(record.file.ext || extOf(filePath)).toLowerCase();
    type = MIME_BY_EXT[ext] || 'application/octet-stream';
    headers = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'Cross-Origin-Resource-Policy': 'cross-origin'
    };
    if (request.method === 'HEAD') {
      headers['Content-Length'] = String(stat.size);
      return new Response(null, { status: 200, headers: headers });
    }
    rangeHeader = request.headers.get('range');
    if (rangeHeader) {
      range = parseRange(rangeHeader, stat.size);
      if (range === false) {
        return badRange(stat.size);
      }
      if (range) {
        headers['Content-Range'] = 'bytes ' + range.start + '-' + range.end + '/' + stat.size;
        headers['Content-Length'] = String(range.end - range.start + 1);
        return new Response(stream.Readable.toWeb(fs.createReadStream(filePath, {
          start: range.start,
          end: range.end
        })), {
          status: 206,
          headers: headers
        });
      }
    }
    headers['Content-Length'] = String(stat.size);
    return new Response(stream.Readable.toWeb(fs.createReadStream(filePath)), {
      status: 200,
      headers: headers
    });
  });
}

module.exports = {
  registerMediaProtocol: registerMediaProtocol,
  MIME_BY_EXT: MIME_BY_EXT
};
