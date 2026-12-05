#!/usr/bin/env node
'use strict';

var fs = require('fs');
var path = require('path');
var childProcess = require('child_process');

var ROOT = path.dirname(__dirname);
var SKIP_DIRS = ['node_modules', '.npm-cache', '.electron-cache', '.smoke-user-data', '.git', 'artifacts'];
var SKIP_FILES = ['tools/check-es5.js'];
var failures = [];
var checked = 0;

var RULES = [
  { name: 'let / const declaration', pattern: /\b(?:let|const)\s+[A-Za-z_$\u4e00-\u9fa5]/g },
  { name: 'arrow function', pattern: /\)\s*=>|=>\s*(?:[A-Za-z_$(\[{'"])/g },
  { name: 'class declaration', pattern: /\bclass\s+[A-Za-z_$]/g },
  { name: 'async / await', pattern: /\basync\s+(?:function\b|\(|[A-Za-z_$])|\bawait\s+/g },
  { name: 'destructuring declaration', pattern: /\b(?:var|let|const)\s*[\[{]/g },
  { name: 'for...of loop', pattern: /\bfor\s*\([^;)]*\bof\b/g }
];

function walk(dir, output) {
  var entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.forEach(function visit(entry) {
    var full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.indexOf(entry.name) === -1) {
        walk(full, output);
      }
      return;
    }
    if (/\.js$/.test(entry.name)) {
      output.push(full);
    }
  });
}

function lineOf(content, index) {
  return content.slice(0, index).split('\n').length;
}

function scanPatterns(file, content) {
  var relative = path.relative(ROOT, file).replace(/\\/g, '/');
  var i;
  var rule;
  var match;
  if (SKIP_FILES.indexOf(relative) !== -1) {
    return;
  }
  checked += 1;
  for (i = 0; i < RULES.length; i += 1) {
    rule = RULES[i];
    rule.pattern.lastIndex = 0;
    while ((match = rule.pattern.exec(content)) !== null) {
      failures.push(relative + ':' + lineOf(content, match.index) + '  ' + rule.name + '  -> ' + match[0].replace(/\s+/g, ' '));
    }
  }
  if (content.indexOf(String.fromCharCode(96)) !== -1) {
    failures.push(relative + '  template literal (backtick)');
  }
  var functionPattern = /function\s*[A-Za-z_$]*\s*\(([^)]*)\)/g;
  while ((match = functionPattern.exec(content)) !== null) {
    if (/[\[{]/.test(match[1])) {
      failures.push(relative + ':' + lineOf(content, match.index) + '  parameter destructuring');
    }
  }
}

function walkAndScan() {
  var files = [];
  walk(ROOT, files);
  files.forEach(function inspect(file) {
    var content = fs.readFileSync(file, 'utf8');
    scanPatterns(file, content);
    try {
      childProcess.execFileSync(process.execPath, ['--check', file], { stdio: 'ignore' });
    } catch (error) {
      failures.push(path.relative(ROOT, file).replace(/\\/g, '/') + '  syntax check failed');
    }
  });
}

walkAndScan();

if (failures.length) {
  console.error('ES5 redline check failed:');
  failures.forEach(function print(item) {
    console.error('  ' + item);
  });
  process.exit(1);
}

console.log('ES5 redline check passed: ' + checked + ' JavaScript files, 0 violations.');
