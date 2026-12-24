#!/usr/bin/env node
/* Runs every test suite side by side: core, research/ and each trade. The
   suites don't share files, so the order doesn't matter. Output is printed one
   suite at a time and saved to tests/last-run.txt.
   Run: npm test */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SUITES = ['tests/unit.js', 'tests/e2e.js', 'tests/research-unit.js', 'tests/research-e2e.js'];
for (const trade of fs.readdirSync(path.join(ROOT, 'trades'))) {
  for (const file of ['unit.js', 'e2e.js']) {
    const suite = 'trades/' + trade + '/tests/' + file;
    if (fs.existsSync(path.join(ROOT, suite))) SUITES.push(suite);
  }
}

function run(suite) {
  return new Promise((resolve) => {
    let out = '';
    const p = spawn(process.execPath, [path.join(ROOT, suite)], { cwd: ROOT });
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => {
      console.log('\n===== ' + suite + ' =====\n' + out);
      const total = (out.match(/^.*: \d+ passed, \d+ failed$/m) || ['no result'])[0];
      resolve({ out, ok: code === 0, summary: (code === 0 ? 'ok    ' : 'FAIL  ') + suite + '  ' + total });
    });
  });
}

Promise.all(SUITES.map(run)).then((results) => {
  const summary = results.map((r) => r.summary).join('\n');
  const log = results.map((r, i) => '===== ' + SUITES[i] + ' =====\n' + r.out).join('\n');
  fs.writeFileSync(path.join(__dirname, 'last-run.txt'), 'OuterSkeleton test run ' + new Date().toISOString() + '\n\n' + summary + '\n\n' + log);
  console.log('\n' + summary + '\nFull output: tests/last-run.txt');
  process.exitCode = results.every((r) => r.ok) ? 0 : 1;
});
