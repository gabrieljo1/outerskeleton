#!/usr/bin/env node
/* Measures rival websites and our own preview the same way, at 390x844.
   Usage:
     node research/measure.js --skeleton trades/<trade> --area <area>
       [--shop sample-shop] [--only id,id,ours] [--max-pages 5] [--pace-ms 3000] [--local-only]
   Reads  <skeleton>/research/<area>/competitors.json
   Writes <skeleton>/research/<area>/measurements.json and raw/ (screenshots and page text; git-ignored).
   Our preview is built with the skeleton's own build.js and served by OuterSkeleton's tests/server.js.
   Nothing in core/ uses this folder. */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const F = require('./lib/files');
const { measureSite } = require('./lib/measure-site');

async function main(argv) {
  const a = F.args(argv);
  const P = F.areaPaths(a.skeleton, a.area);
  const shop = a.shop || 'sample-shop';
  const comps = F.readJson(P.competitors, null);
  if (!comps) throw new Error('No ' + P.competitors + ' yet. Write it from the search results first (see research/README.md).');
  const v = F.validateCompetitors(comps);
  v.warnings.forEach((w) => console.log('Note: ' + w));
  if (v.errors.length) throw new Error('competitors.json:\n  - ' + v.errors.join('\n  - '));
  const only = a.only ? String(a.only).split(',') : null;
  const want = (id) => !only || only.includes(id);
  const localOnly = !!a['local-only'];
  const guard = localOnly ? (u) => { try { return ['127.0.0.1', 'localhost'].includes(new URL(u).hostname); } catch (e) { return false; } } : null;

  fs.mkdirSync(P.dir, { recursive: true });
  const gi = path.join(P.research, '.gitignore');
  if (!fs.existsSync(gi)) fs.writeFileSync(gi, '# Screenshots and page text from rival sites stay on this computer\n*/raw/\n');

  const store = F.readJson(P.measurements, { sites: [], oursHistory: [] });
  const put = (s) => { store.sites = store.sites.filter((x) => x.id !== s.id).concat([s]); };
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const common = { areaDir: P.dir, maxPages: Number(a['max-pages'] || 5), paceMs: a['pace-ms'] === undefined ? 3000 : Number(a['pace-ms']), guard, fetch: localOnly ? localFetch : undefined };
  try {
    for (const c of comps.competitors) {
      if (!want(c.id)) continue;
      if (!c.website) { put({ id: c.id, name: c.name, url: null, noWebsite: true }); console.log(c.name + ': no website (recorded)'); continue; }
      const rawDir = path.join(P.raw, c.id);
      fs.rmSync(rawDir, { recursive: true, force: true });
      console.log('Measuring ' + c.name + ' (' + c.website + ')');
      const s = await measureSite(browser, { id: c.id, name: c.name, url: c.website }, Object.assign({ rawDir }, common));
      put(s);
      report(s);
    }
    if (want('ours')) {
      let out = '';
      try { out = execFileSync(process.execPath, ['build.js', shop, '--preview'], { cwd: P.skeleton, encoding: 'utf8' }); } catch (e) { throw new Error('Our preview did not build:\n' + (e.stdout || '') + (e.stderr || '')); }
      if (a.verbose) console.log(out);
      const root = path.join(P.skeleton, 'dist', 'preview', shop);
      const { serve } = require(path.join(__dirname, '..', 'tests', 'server.js'));
      const srv = await serve(root);
      try {
        const rawDir = path.join(P.raw, 'ours');
        fs.rmSync(rawDir, { recursive: true, force: true });
        console.log('Measuring our preview of "' + shop + '" on ' + srv.url);
        const s = await measureSite(browser, { id: 'ours', name: 'Our preview', url: srv.url, own: true }, Object.assign({ rawDir }, common, { paceMs: 0, guard: (u) => u.startsWith(srv.url) || /^(data|blob|about):/.test(u) }));
        s.shop = shop;
        s.url = 'local preview of ' + shop;
        put(s);
        store.oursHistory = (store.oursHistory || []).concat([{ measuredAt: s.measuredAt, shop, features: s.features, metrics: s.metrics }]);
        report(s);
      } finally { srv.server.close(); }
    }
  } finally { await browser.close(); }
  store.measuredWith = { tool: 'OuterSkeleton research/measure.js', viewport: '390x844', at: new Date().toISOString() };
  F.writeJson(P.measurements, store);
  console.log('\nWrote ' + path.relative(process.cwd(), P.measurements));
  return 0;
}

/* --local-only: robots.txt may be fetched from this machine only. */
function localFetch(url, opts) {
  const h = new URL(url).hostname;
  if (!['127.0.0.1', 'localhost'].includes(h)) return Promise.reject(new Error('blocked: ' + h + ' is not local'));
  return fetch(url, opts);
}

function report(s) {
  if (s.skipped) { console.log('  skipped: ' + s.skipped + ' (' + s.robots.note + ')'); return; }
  const errs = s.pages.filter((p) => p.error);
  console.log('  ' + s.pages.length + ' pages (' + s.pages.map((p) => p.kind).join(', ') + '), robots: ' + s.robots.note + (errs.length ? ', ' + errs.length + ' failed: ' + errs.map((p) => p.error).join('; ') : ''));
  if (s.blocked && s.blocked.length) console.log('  blocked ' + s.blocked.length + ' requests that would have left this machine');
}

if (require.main === module) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 1; });
}
module.exports = { main };
