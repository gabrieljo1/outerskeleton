#!/usr/bin/env node
/* A small linter with no packages. Checks every file git would track:
   JavaScript parses and is strict, JSON parses, whitespace is tidy, and
   nothing personal or real has slipped in. Run: npm run lint */
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').filter((f) => f && fs.existsSync(path.join(ROOT, f)));
const problems = [];

for (const f of files.filter((f) => /\.(js|json|css|html|md|yml|svg|txt)$/.test(f))) {
  const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const bad = (msg) => problems.push(f + ': ' + msg);
  if (/\.js$/.test(f)) {
    try { new vm.Script(text, { filename: f }); } catch (e) { bad('does not parse: ' + e.message); }
    if (!/^\s*'use strict';/m.test(text)) bad("no 'use strict'");
  }
  if (/\.json$/.test(f)) { try { JSON.parse(text); } catch (e) { bad('is not valid JSON: ' + e.message); } }
  if (/\.(js|css|json)$/.test(f)) {
    text.split(/\r?\n/).forEach((line, i) => {
      if (/\s$/.test(line)) bad('line ' + (i + 1) + ' ends with a space');
      if (/\t/.test(line)) bad('line ' + (i + 1) + ' has a tab');
    });
    if (!text.endsWith('\n')) bad('no newline at the end');
  }
  if (/[A-Z]:\\+Users\\|\/(home|Users)\/[a-z]+\//.test(text)) bad('has a personal file path');
}

// Real shops belong in a private repo. The two here must say they are invented.
for (const f of files.filter((f) => /^trades\/[^/]+\/clients\//.test(f))) {
  if (!/\/clients\/(sample-shop|demo-shop)\//.test(f)) problems.push(f + ': only sample-shop and demo-shop may be in this repo');
  if (f.endsWith('shop.json') && JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')).sample !== true) problems.push(f + ': must be marked "sample": true');
}

problems.forEach((p) => console.log(p));
console.log('Lint: ' + files.length + ' files, ' + problems.length + ' problems');
process.exitCode = problems.length ? 1 : 0;
