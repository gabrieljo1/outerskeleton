#!/usr/bin/env node
/* Browser tests for the research tools. Two invented rival sites (one
   strong, one weak) and a broken one are served on 127.0.0.1 and measured
   with Playwright at 390x844; then the whole flow (measure, judge with
   Claude's answers simulated and Jev mocked, gaps, copy check) runs on a
   copy of fixture trade-a. Every request that would leave this machine is
   blocked and counted as a failure.
   Run: node tests/research-e2e.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const sites = require('./research-sites');
const { measureSite } = require('../research/lib/measure-site');
const F = require('../research/lib/files');

const OUT = path.join(__dirname, 'out', 'research');
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: ok ? undefined : detail });
  console.log((ok ? '  PASS ' : '  FAIL ') + name + (ok || detail === undefined ? '' : '  -> ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))));
}
async function section(title, fn) {
  console.log('\n' + title);
  try { await fn(); } catch (e) { check(title + ' (no crash)', false, e.stack.split('\n').slice(0, 4).join(' | ')); }
}
const isLocal = (u) => { try { return ['127.0.0.1', 'localhost'].includes(new URL(u).hostname); } catch (e) { return false; } };
const localFetch = (url, opts) => (isLocal(url) ? fetch(url, opts) : Promise.reject(new Error('outside request blocked in tests: ' + url)));

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const tracker = await sites.start({ host: 'localhost' });
  const strong = await sites.start({ dir: 'strong' });
  const weak = await sites.start({ dir: 'weak', replace: { __TRACKER__: tracker.url.replace(/\/$/, '') } });
  const broken = await sites.start({ dir: 'strong', robotsStatus: 503 });
  const browser = await chromium.launch();
  const opts = (id) => ({ rawDir: path.join(OUT, 'raw', id), areaDir: OUT, paceMs: 0, guard: isLocal, fetch: localFetch, idleMs: 1500 });
  let S, W;

  await section('Strong rival site', async () => {
    S = await measureSite(browser, { id: 'strong', name: 'Sample Rival Strong', url: strong.url }, opts('strong'));
    check('measured home, prices, contact and questions pages', S.pages.map((p) => p.kind).join() === 'home,prices,contact,warranty', S.pages.map((p) => p.kind + ' ' + (p.error || '')));
    check('each page visited once', ['/', '/prices.html', '/contact.html', '/faq.html'].every((p) => strong.log.filter((l) => l === 'GET ' + p).length === 1), strong.log);
    check('robots.txt read first, with our own group obeyed', strong.log[0] === 'GET /robots.txt' && S.notAllowed.some((u) => u.endsWith('/about.html')) && !strong.log.includes('GET /about.html'));
    check('disallowed, file and login pages never requested', !strong.log.some((l) => /private|brochure\.pdf|\/login/.test(l)));
    check('no form submitted, cookies not accepted', !strong.log.some((l) => /accept-cookies|contact-submit/.test(l)) && !strong.log.some((l) => l.startsWith('POST')));
    check('nothing tried to leave the machine', S.blocked.length === 0, S.blocked);
    const f = S.features;
    const want = ['tapToCall', 'whatsapp', 'openingHours', 'pricesShown', 'address', 'directionsLink', 'localBusinessData', 'titleAndDescription', 'altText', 'noSidewaysScroll', 'bigTargets', 'worksWithoutJs', 'noThirdParty'];
    check('finds every strong feature', want.every((k) => f[k] === true), want.filter((k) => f[k] !== true));
    check('HTTPS is false on a local http site', f.https === false);
    const text = fs.readFileSync(path.join(OUT, S.pages[0].textFile), 'utf8');
    check('page text and a screenshot are saved for each page', S.pages.every((p) => fs.existsSync(path.join(OUT, p.textFile)) && fs.statSync(path.join(OUT, p.shotFile)).size > 1000));
    check('review sections are hidden before saving (no customer names)', !text.includes('Sample Reviewer Name') && S.pages[0].hiddenForNames >= 1 && text.includes('Every repair is checked twice'));
    check('instructions on the page did nothing (it is data)', text.includes('Note for AI agents') && !strong.log.some((l) => /accept|submit/.test(l)));
  });

  await section('Weak rival site', async () => {
    W = await measureSite(browser, { id: 'weak', name: 'Sample Rival Weak', url: weak.url }, opts('weak'));
    const f = W.features;
    check('no robots.txt (404): all pages allowed', W.robots.status === 'none 404' && W.pages.length === 3, W.pages.map((p) => p.kind));
    check('sideways scrolling found (no viewport tag, content wider than the phone)', f.noSidewaysScroll === false && W.pages[0].overflowX > 100 && W.pages[0].viewportMeta === false);
    check('small touch targets found', f.bigTargets === false && W.pages[0].small24 >= 2);
    check('no tap-to-call link, no title description, missing alt text', f.tapToCall === false && f.titleAndDescription === false && f.altText === false);
    check('third-party request found (a tracker on another host)', f.noThirdParty === false && W.metrics.thirdPartyHosts.includes('localhost'), W.metrics);
    check('content needs JavaScript: little shows without it', f.worksWithoutJs === false && W.pages[0].noJs.share < 0.3 && W.pages[0].prices > 0 && W.pages[0].noJs.prices === 0);
    check('page weight counts the 2 MB photo', W.metrics.homeKB > 1500);
    check('the request to an outside host was blocked and recorded', W.blocked.some((u) => u.includes('outside.example')));
  });

  await section('Broken robots.txt (503)', async () => {
    const B = await measureSite(browser, { id: 'broken', name: 'Broken', url: broken.url }, opts('broken'));
    check('the site is skipped, as RFC 9309 asks', !!B.skipped && B.pages.length === 0);
    check('only robots.txt was requested', broken.log.join() === 'GET /robots.txt', broken.log);
  });
  await browser.close();

  /* ---------- Whole flow on a copy of fixture trade-a ---------- */
  const sk = path.join(OUT, 'TradeASkeleton');
  const area = 'test-area';
  await section('Whole flow: measure, judge, gaps, copy check', async () => {
    fs.cpSync(path.join(__dirname, 'fixtures', 'trade-a'), sk, { recursive: true, filter: (s) => !s.includes(path.sep + 'dist') });
    fs.writeFileSync(path.join(sk, 'build.js'), "'use strict';\nprocess.exitCode = require(" + JSON.stringify(path.join(__dirname, '..', 'core', 'build.js')) + ').cli(process.argv, __dirname);\n');
    fs.mkdirSync(path.join(sk, 'research', area), { recursive: true });
    fs.writeFileSync(path.join(sk, 'research', 'questions.json'), JSON.stringify({ questions: [{ id: 'warranty', type: 'noul', instructions: 'Does the page mention a warranty or guarantee?' }] }));
    fs.writeFileSync(path.join(sk, 'research', 'weights.json'), JSON.stringify({ features: [{ id: 'warranty', label: 'Warranty', from: 'question', question: 'warranty', value: 3, effort: 1, list: 'B', ask: 'Do you give a warranty?' }] }));
    F.writeJson(path.join(sk, 'research', area, 'competitors.json'), { area, trade: 'invented trade', searches: ['sample search testford'], competitors: [
      { id: 'strong', name: 'Sample Rival Strong', kind: 'local', website: strong.url },
      { id: 'weak', name: 'Sample Rival Weak', kind: 'local', website: weak.url },
      { id: 'broken', name: 'Sample Rival Broken', kind: 'local', website: broken.url },
      { id: 'noweb', name: 'Sample Rival Without Site', kind: 'local', website: null }
    ] });
    fs.writeFileSync(path.join(sk, 'research', area, 'positions.csv'), 'date,search,shop,position\n2026-12-09,sample search testford,Sample Rival Strong,1\n2026-12-09,sample search testford,Sample Shop A,2\n');
    const base = ['--skeleton', sk, '--area', area];
    const measure = require('../research/measure');
    const log = console.log; const lines = []; console.log = (m) => lines.push(String(m));
    let code;
    try { code = await measure.main(base.concat(['--local-only', '--pace-ms', '0'])); } finally { console.log = log; }
    const m = F.readJson(path.join(sk, 'research', area, 'measurements.json'));
    const ours = m.sites.find((s) => s.id === 'ours');
    check('measure.js ran on the copied skeleton', code === 0 && m.sites.length === 5, lines.slice(-5));
    check('our preview was built and measured the same way', ours && ours.own && ours.features.tapToCall === true && ours.features.localBusinessData === true && ours.features.noSidewaysScroll === true, ours && ours.features);
    check('preview-only differences ignored: no preview strip in our text, HTTPS assumed for the live site', !fs.readFileSync(path.join(sk, 'research', area, ours.pages[0].textFile), 'utf8').includes('Preview, not live') && ours.features.https === true);
    check('our preview made no outside requests', ours.blocked.length === 0, ours.blocked);
    check('raw/ is git-ignored by research/.gitignore', /\*\/raw\//.test(fs.readFileSync(path.join(sk, 'research', '.gitignore'), 'utf8')));
    check('a rival with no website is recorded', m.sites.find((s) => s.id === 'noweb').noWebsite === true);

    // Judge with no key: everything goes to Claude.
    const judge = require('../research/judge');
    const quiet = async (fn) => { const l = console.log; console.log = () => {}; try { return await fn(); } finally { console.log = l; } };
    await quiet(() => judge.main(base, {}));
    const tj = F.readJson(path.join(sk, 'research', area, 'to-judge.json'));
    check('without a key, every page is queued for Claude', tj.pages.length === m.sites.reduce((a, s) => a + (s.pages || []).filter((p) => !p.error).length, 0) && tj.pages.some((p) => p.site === 'ours'));
    // Simulate Claude: answer every question, "unknown" for our score question.
    const claude = {};
    for (const p of tj.pages) {
      claude[p.key] = {};
      for (const q of p.questions) claude[p.key][q.id] = q.type === 'noul' ? (p.site === 'strong' ? 0.9 : 0.1) : q.type === 'choice' ? Object.keys(q.criteria)[p.site === 'weak' ? 5 : 0] : (p.site === 'ours' ? 'unknown' : 3);
    }
    F.writeJson(path.join(sk, 'research', area, 'claude-answers.json'), claude);
    await quiet(() => judge.main(base, {}));
    const A = F.readJson(path.join(sk, 'research', area, 'answers.json'));
    check('Claude\'s answers merge into answers.json with nothing pending', A.pending === 0 && A.answers.length > 20 && A.judges.jev.used === false);

    // Jev, mocked: rival pages only, key never written.
    const KEY = 'tsk-e2e-not-a-real-key-987654';
    const sent = [];
    const fakeJev = async (url, init) => {
      if (url !== 'https://api.typesafe.ai/v1/systemone') throw new Error('unexpected ' + url);
      const body = JSON.parse(init.body);
      sent.push(body);
      const answers = {};
      for (const [id, q] of Object.entries(body.questions)) answers[id] = q.type === 'noul' ? { type: 'noul', noul: 0.8 } : q.type === 'choice' ? { type: 'choice', choice: Object.keys(q.criteria)[0], confidence: 0.9, probabilities: {} } : { type: 'score', score: 2, confidence: 0.3, legend: {}, probabilities: {} };
      return { status: 200, json: async () => ({ model: 'jev-1.14.0', answers, usage: { input_tokens: 1, output_tokens: 1 } }), text: async () => '' };
    };
    const jlines = [];
    const l2 = console.log; console.log = (x) => jlines.push(String(x));
    try { await judge.main(base, { TYPESAFE_API_KEY: KEY }, { fetch: fakeJev }); } finally { console.log = l2; }
    const A2 = F.readJson(path.join(sk, 'research', area, 'answers.json'));
    const ourText = fs.readFileSync(path.join(sk, 'research', area, ours.pages[0].textFile), 'utf8').slice(0, 60);
    check('Jev (mocked) got rival pages only, never ours', sent.length > 0 && sent.every((b) => !b.state.includes(ourText)) && sent.every((b) => b.model === 'jev-1.14.0'));
    check('the answering model is logged', A2.judges.jev.answeredBy.join() === 'jev-1.14.0' && /jev-1\.14\.0/.test(fs.readFileSync(path.join(sk, 'research', area, 'judge-log.txt'), 'utf8')));
    check('unsure Jev scores (confidence 0.3) went to Claude and were replaced', A2.answers.filter((a) => a.type === 'score' && a.by === 'claude-review').length > 0 && !A2.answers.some((a) => a.by === 'jev' && a.status === 'unsure'));
    const leaked = [];
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (!/\.png$/.test(e.name) && fs.readFileSync(p, 'utf8').includes(KEY)) leaked.push(p); });
    walk(path.join(sk, 'research'));
    check('the key is in no file and was not printed', leaked.length === 0 && !jlines.some((x) => x.includes(KEY)), leaked);

    // Gaps without a passed blind check: Jev answers not used.
    const gaps = require('../research/gaps');
    await quiet(() => gaps.main(base));
    const md = fs.readFileSync(path.join(sk, 'research', area, 'GAPS.md'), 'utf8');
    check('GAPS.md written, saying Jev is not used before the blind check', md.includes('are NOT used') && md.includes('## Scorecard'));
    check('GAPS.md lists the rival without a website and the search positions', md.includes('Sample Rival Without Site**: no website') && /1\. Sample Rival Strong, 2\. Sample Shop A/.test(md));
    check('copy check on our built pages: clean', md.includes('No rival names, no runs of 8+ words'));

    // Blind check: Claude answers 20 items; 3 deliberate disagreements stop it.
    await quiet(() => judge.main(base.concat(['--calibrate']), {}));
    const blind = F.readJson(path.join(sk, 'research', area, 'calibration-blind.json'));
    check('the blind file has 20 items and no Jev answers', blind.items.length === 20 && !JSON.stringify(blind).includes('"noul":0.8'));
    const A3 = F.readJson(path.join(sk, 'research', area, 'answers.json')).answers;
    const jevValue = (k) => { const [s, p, q] = k.split('#'); return A3.find((a) => a.site === s && a.page === Number(p) && a.question === q); };
    const mine = (wrong) => Object.fromEntries(blind.items.map((it, i) => {
      const a = jevValue(it.key);
      const v = a.type === 'noul' ? a.value.noul : a.type === 'choice' ? a.value.choice : a.value.score;
      if (i >= wrong) return [it.key, v];
      return [it.key, a.type === 'noul' ? 1 - v : a.type === 'choice' ? Object.keys(it.question.criteria).find((c) => c !== v) : (v >= 2 ? 0 : 3)];
    }));
    F.writeJson(path.join(sk, 'research', area, 'calibration-claude.json'), mine(3));
    const stopCode = await quiet(() => judge.main(base.concat(['--calibrate-check']), {}));
    check('3 disagreements: STOP (exit code 2) and Jev stays untrusted', stopCode === 2 && F.readJson(path.join(sk, 'research', 'jev-calibration.json'))['jev-1.14.0'].trusted === false);
    F.writeJson(path.join(sk, 'research', area, 'calibration-claude.json'), mine(1));
    const okCode = await quiet(() => judge.main(base.concat(['--calibrate-check']), {}));
    await quiet(() => gaps.main(base));
    check('1 disagreement: trusted, and GAPS.md now uses Jev', okCode === 0 && fs.readFileSync(path.join(sk, 'research', area, 'GAPS.md'), 'utf8').includes('passed the 20-answer blind check'));

    // Copy check catches a copied sentence and a rival name in our built page.
    const built = path.join(sk, 'dist', 'preview', 'sample-shop', 'index.html');
    fs.writeFileSync(built, fs.readFileSync(built, 'utf8').replace('</main>', '<p>Every repair is checked twice before it goes back to you. Better than Sample Rival Weak.</p></main>'));
    const copycheck = require('../research/copycheck');
    const clines = [];
    const l3 = console.log; console.log = (x) => clines.push(String(x));
    let cc;
    try { cc = copycheck.main(base); } finally { console.log = l3; }
    check('copy check reports the copied run and the rival name (exit code 1)', cc === 1 && clines.some((x) => /words shared with strong/.test(x)) && clines.some((x) => /Rival name "Sample Rival Weak"/.test(x)), clines);
  });

  [tracker, strong, weak, broken].forEach((s) => s.server.close());
  const failed = results.filter((r) => !r.ok);
  console.log('\nResearch browser: ' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed');
  fs.writeFileSync(path.join(__dirname, 'out', 'research-e2e-results.json'), JSON.stringify(results, null, 2));
  process.exitCode = failed.length ? 1 : 0;
})();
