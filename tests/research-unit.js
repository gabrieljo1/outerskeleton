#!/usr/bin/env node
/* Unit tests for the research tools (research/): robots.txt rules, page
   picking, text, the copy check, both judges (Jev mocked: no request leaves
   this machine), the gap analysis and the report. Also checks that no build
   depends on research/, and that BUILD-A-SKELETON.md's steps are numbered
   in order with every reference pointing at the right step.
   Run: node tests/research-unit.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');
const robots = require('../research/lib/robots');
const T = require('../research/lib/text');
const { pickPages, summarise } = require('../research/lib/measure-site');
const C = require('../research/lib/copycheck');
const J = require('../research/lib/judge');
const jev = require('../research/lib/jev');
const G = require('../research/lib/gaps');
const F = require('../research/lib/files');
const R = require('../research/lib/report');

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: ok ? undefined : detail });
  console.log((ok ? '  PASS ' : '  FAIL ') + name + (ok || detail === undefined ? '' : '  -> ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))));
}
async function section(title, fn) {
  console.log('\n' + title);
  try { await fn(); } catch (e) { check(title + ' (no crash)', false, e.stack.split('\n').slice(0, 3).join(' | ')); }
}
/* A fetch stand-in: records calls and answers from a function. Never touches the network. */
function mockFetch(answer) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    const r = await answer(url, init, calls.length);
    return { status: r.status || 200, json: async () => r.body, text: async () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body || '')) };
  };
  f.calls = calls;
  return f;
}

(async () => {
  /* ---------- robots.txt ---------- */
  await section('robots.txt (RFC 9309)', async () => {
    const txt = 'User-agent: *\nDisallow: /private/\nAllow: /private/open.html\n\nUser-agent: OtherBot\nDisallow: /\n\nUser-agent: outerskeletonresearch\nDisallow: /about\nDisallow: /*.pdf$\n';
    const g = robots.parse(txt);
    const ours = robots.rulesFor(g, robots.TOKEN);
    check('our own group is used, matched case-insensitively', ours.some((r) => r.path === '/about') && !ours.some((r) => r.path === '/private/'));
    check('our group: /about is disallowed, / is allowed', !robots.allowed(ours, '/about') && robots.allowed(ours, '/'));
    check('$ and * patterns work', !robots.allowed(ours, '/files/a.pdf') && robots.allowed(ours, '/files/a.pdf?x=1'));
    const star = robots.rulesFor(g, 'SomethingElse');
    check('with no group for us, "*" applies', !robots.allowed(star, '/private/x.html'));
    check('the longest match wins (Allow beats a shorter Disallow)', robots.allowed(star, '/private/open.html'));
    check('a tie goes to Allow', robots.allowed(robots.rulesFor(robots.parse('User-agent: *\nDisallow: /a\nAllow: /a\n'), 'x'), '/a'));
    check('empty Disallow allows everything', robots.allowed(robots.rulesFor(robots.parse('User-agent: *\nDisallow:\n'), 'x'), '/anything'));
    const r404 = await robots.load('http://127.0.0.1:1/', { fetch: mockFetch(() => ({ status: 404, body: '' })) });
    check('404 robots.txt: everything allowed', r404.canFetch('http://127.0.0.1:1/x'));
    const r503 = await robots.load('http://127.0.0.1:1/', { fetch: mockFetch(() => ({ status: 503, body: '' })) });
    check('5xx robots.txt: nothing allowed (site skipped)', !r503.canFetch('http://127.0.0.1:1/'));
    const rErr = await robots.load('http://127.0.0.1:1/', { fetch: async () => { throw new Error('refused'); } });
    check('unreachable robots.txt: nothing allowed', !rErr.canFetch('http://127.0.0.1:1/') && rErr.status === 'unreachable');
    const f = mockFetch(() => ({ status: 200, body: 'User-agent: *\nDisallow: /x\n' }));
    const rOk = await robots.load('http://127.0.0.1:1/some/page', { fetch: f });
    check('robots.txt is read from the site root with our user agent', f.calls[0].url === 'http://127.0.0.1:1/robots.txt' && /OuterSkeletonResearch/.test(f.calls[0].init.headers['User-Agent']) && !rOk.canFetch('http://127.0.0.1:1/x/y'));
  });

  /* ---------- Text ---------- */
  await section('Text helpers', () => {
    const html = '<html><head><title>T</title><script>var hidden="secret words"</script><style>p{}</style></head><body><div class="preview-strip"><p>Preview, not live.</p></div><p>Hello &amp; welcome</p><noscript>Shown without JS</noscript><a href="tel:+441">x</a></body></html>';
    const t = T.htmlToText(html, { dropClass: 'preview-strip' });
    check('no-JS text drops scripts and styles', !t.includes('secret') && !t.includes('p{}'));
    check('no-JS text keeps <noscript> and decodes entities', t.includes('Shown without JS') && t.includes('Hello & welcome'));
    check('the preview strip is ignored (a preview-only difference)', !t.includes('Preview, not live'));
    check('links are listed from raw HTML', T.linksIn(html).includes('tel:+441'));
    const s = T.signals('Screen £49, battery £39.50. Monday to Friday 9am to 5:30pm. ZZ99 9ZZ');
    check('signals: prices, hours and postcode', s.prices === 2 && s.hours && s.postcode);
    check('signals: no false hours or postcode in plain text', !T.signals('We fix phones quickly').hours && !T.signals('We fix phones').postcode);
  });

  /* ---------- Page picking ---------- */
  await section('Choosing up to 5 pages', () => {
    const links = [
      { href: 'https://shop.example/prices', text: 'Prices' }, { href: 'https://www.shop.example/contact-us', text: 'Contact' },
      { href: 'https://shop.example/about', text: 'About' }, { href: 'https://shop.example/faq', text: 'FAQ' },
      { href: 'https://shop.example/blog', text: 'Blog' }, { href: 'https://shop.example/price-list.pdf', text: 'Price list' },
      { href: 'https://shop.example/my-account', text: 'Account' }, { href: 'https://shop.example/cart', text: 'Basket' },
      { href: 'https://other.example/prices', text: 'Prices elsewhere' }, { href: 'https://shop.example/#top', text: 'Top' },
      { href: 'mailto:a@shop.example', text: 'Email' }
    ];
    const p = pickPages('https://shop.example/', links, 4);
    check('picks prices, contact, about and warranty/FAQ in that order', p.map((x) => x.kind).join() === 'prices,contact,about,warranty', p);
    check('never picks files, accounts, carts, other sites or the same page', !p.some((x) => /pdf|account|cart|other\.example|#top/.test(x.url)));
    check('stops at the page limit', pickPages('https://shop.example/', links, 2).length === 2);
  });

  /* ---------- Copy check ---------- */
  await section('Copy check', () => {
    const rival = { site: 'r1', name: 'Sample Rival Strong', texts: ['Every repair is checked twice before it goes back to you. Monday 9am to 5pm Tuesday 9am to 5pm Wednesday 9am to 5pm'] };
    const copied = C.check([{ file: 'index.html', text: 'Hello. Every repair is checked twice before it goes back to you today.' }], [rival]);
    check('a run of 8+ words from a rival page is reported', copied.runs.length === 1 && copied.runs[0].words >= 8, copied.runs);
    const seven = C.check([{ file: 'index.html', text: 'every repair is checked twice before it stays' }], [rival]);
    check('7 shared words are not reported', seven.runs.length === 0);
    const hours = C.check([{ file: 'index.html', text: 'Monday 9am to 5pm Tuesday 9am to 5pm Wednesday 9am to 5pm' }], [rival]);
    check('runs of only days and times are ignored', hours.runs.length === 0, hours.runs);
    const named = C.check([{ file: 'index.html', text: 'Better than sample rival strong!' }], [rival]);
    check('a rival name is reported', named.nameHits.length === 1);
    const best = C.check([{ file: 'index.html', text: 'The cheapest repairs in town' }], [rival]);
    check('best / cheapest / fastest claims are reported', best.superlatives.length === 1 && best.superlatives[0].word.toLowerCase() === 'cheapest');
    const clean = C.check([{ file: 'index.html', text: 'Screen repairs in Testford. Ask for a price on WhatsApp.' }], [rival]);
    check('clean pages pass', clean.clean);
    const built = C.ourText('<title>Sample Shop</title><meta name="description" content="Invented"><body><div class="preview-strip"><p>Preview, not live.</p></div><p>Body text</p></body>');
    check('our page text includes title and description, not the preview strip', built.includes('Sample Shop') && built.includes('Invented') && !built.includes('Preview, not live'));
  });

  /* ---------- Questions and the Claude judge ---------- */
  const QS = [
    { id: 'warranty', type: 'noul', instructions: 'Does the page mention a warranty?' },
    { id: 'depth', type: 'score', instructions: 'How complete is the price list?', criteria: ['none', 'some', 'most', 'all'] },
    { id: 'action', type: 'choice', pages: ['home'], instructions: 'What is the main action here?', criteria: { call: 'Phone', visit: 'Come in' } }
  ];
  await section('Questions and the Claude judge', () => {
    check('the general questions.json is valid', J.validateQuestions(F.readJson(path.join(ROOT, 'research', 'questions.json')).questions).length === 0);
    const pr = path.join(ROOT, 'trades', 'phone-repair', 'research', 'questions.json');
    check('the phone-repair trade questions are valid', J.validateQuestions(F.readJson(pr).questions).length === 0, J.validateQuestions(F.readJson(pr).questions));
    const bad = J.validateQuestions([{ id: 'x', type: 'maybe', instructions: 'Is it?' }, { id: 'y', type: 'choice', instructions: 'Which one is it?', criteria: { a: 'A' } }, { id: 'y', type: 'score', instructions: 'How much is it?', criteria: ['a'] }]);
    check('bad questions are refused (type, criteria, duplicates)', bad.length >= 4, bad);
    check('unsure: noul between 0.3 and 0.7', J.unsure('noul', { noul: 0.5 }) && !J.unsure('noul', { noul: 0.3 }) && !J.unsure('noul', { noul: 0.71 }));
    check('unsure: confidence under 0.5', J.unsure('score', { score: 2, confidence: 0.49 }) && !J.unsure('choice', { choice: 'call', confidence: 0.5 }));
    check('Claude short answers are read by type', J.readClaudeValue(QS[0], 0.9).noul === 0.9 && J.readClaudeValue(QS[1], 2).score === 2 && J.readClaudeValue(QS[2], 'visit').choice === 'visit' && J.readClaudeValue(QS[0], 'unknown') === 'unknown');
    let threw = 0;
    for (const [q, v] of [[QS[0], 1.5], [QS[1], 7], [QS[2], 'email']]) { try { J.readClaudeValue(q, v); } catch (e) { threw++; } }
    check('out-of-range Claude answers are refused', threw === 3);
    const ms = { sites: [{ id: 'r1', pages: [{ kind: 'home', textFile: 'raw/r1/1-home.txt', url: 'u1' }, { kind: 'prices', textFile: 'raw/r1/2-prices.txt', url: 'u2' }, { kind: 'contact', error: 'timeout' }] }] };
    const pages = J.pagesToJudge(ms, QS);
    check('choice limited to home pages; failed pages skipped', pages.length === 2 && pages[0].questions.length === 3 && pages[1].questions.length === 2);
  });

  /* ---------- Jev (mocked) ---------- */
  await section('Jev judge (mocked; no request leaves this machine)', async () => {
    const KEY = 'tsk-test-not-a-real-key-123456';
    const good = { model: 'jev-1.14.0', answers: { warranty: { type: 'noul', noul: 0.92 }, depth: { type: 'score', score: 2.4, confidence: 0.8, legend: {}, probabilities: {} }, action: { type: 'choice', choice: 'call', confidence: 0.7, probabilities: { call: 0.7, visit: 0.3 } } }, usage: { input_tokens: 10, output_tokens: 3 } };
    const f = mockFetch(() => ({ body: good }));
    const r = await jev.ask({ key: KEY, text: 'Page text', questions: QS, fetch: f });
    const c = f.calls[0];
    const body = JSON.parse(c.init.body);
    check('POST to the documented endpoint with a Bearer key', c.url === 'https://api.typesafe.ai/v1/systemone' && c.init.method === 'POST' && c.init.headers.Authorization === 'Bearer ' + KEY);
    check('body has the pinned model, the state and questions keyed by id', body.model === 'jev-1.14.0' && body.state === 'Page text' && body.questions.depth.criteria.length === 4 && body.questions.warranty.type === 'noul');
    check('answers are read per type and the answering model is kept', r.model === 'jev-1.14.0' && r.answers.warranty.noul === 0.92 && r.answers.depth.score === 2.4 && r.answers.action.choice === 'call');
    const busy = mockFetch((u, i, n) => (n === 1 ? { status: 429, body: 'slow down' } : { body: good }));
    const r2 = await jev.ask({ key: KEY, text: 'x', questions: QS, fetch: busy, waitMs: 1 });
    check('a 429 is retried with back-off', busy.calls.length === 2 && r2.answers.warranty.noul === 0.92);
    let msg = '';
    try { await jev.ask({ key: KEY, text: 'x', questions: QS, fetch: mockFetch(() => ({ status: 401, body: 'bad key' })) }); } catch (e) { msg = e.message; }
    check('a 401 fails without showing the key', /401/.test(msg) && !msg.includes(KEY));
    let wrong = '';
    try { await jev.ask({ key: KEY, text: 'x', questions: QS, fetch: mockFetch(() => ({ body: { model: 'm', answers: { warranty: { type: 'score', score: 1 } } } })) }); } catch (e) { wrong = e.message; }
    check('a wrongly typed answer is refused', /wrong type/.test(wrong));

    // Both judges together: our pages never go to Jev; unsure answers go to Claude.
    const unsureBody = JSON.parse(JSON.stringify(good)); unsureBody.answers.warranty.noul = 0.5;
    const sent = [];
    const f2 = mockFetch((u, init) => { sent.push(JSON.parse(init.body).state); return { body: unsureBody }; });
    const pages = [
      { key: 'r1#1', site: 'r1', own: false, index: 1, kind: 'home', url: 'u', textFile: 'a', questions: QS },
      { key: 'ours#1', site: 'ours', own: true, index: 1, kind: 'home', url: 'u', textFile: 'b', questions: QS }
    ];
    const run = await J.runJudges({ pages, key: KEY, fetch: f2, readText: (x) => (x === 'a' ? 'RIVAL TEXT' : 'OUR TEXT') });
    check('our own page is never sent to Jev', sent.length === 1 && sent[0] === 'RIVAL TEXT');
    check('Jev answers are logged with its model', run.answers.length === 3 && run.answers.every((a) => a.by === 'jev' && a.model === 'jev-1.14.0'));
    check('an unsure Jev answer is queued for Claude to read the page', run.toJudge.some((t) => t.key === 'r1#1' && t.questions.length === 1 && t.questions[0].id === 'warranty'));
    check('our page is queued for Claude', run.toJudge.some((t) => t.key === 'ours#1' && t.questions.length === 3));
    const m = J.mergeClaude(run.answers, run.toJudge, { 'r1#1': { warranty: 0.95 }, 'ours#1': { warranty: 0.1, depth: 'unknown', action: 'call' } });
    const w = m.answers.find((a) => a.site === 'r1' && a.question === 'warranty');
    check('Claude replaces the unsure answer and the Jev value is kept', w.by === 'claude-review' && w.value.noul === 0.95 && w.jev.noul === 0.5 && w.status === 'ok');
    check('"unknown" is recorded as unknown', m.answers.find((a) => a.site === 'ours' && a.question === 'depth').status === 'unknown');
    const noKey = await J.runJudges({ pages, key: '', readText: () => 'x' });
    check('with no key, Claude judges every page', noKey.answers.length === 0 && noKey.toJudge.length === 2);
  });

  /* ---------- Calibration ---------- */
  await section('Jev blind check (20 answers, more than 2 disagreements stops)', () => {
    const answers = [];
    for (let i = 1; i <= 25; i++) answers.push({ site: 's' + i, page: 1, question: 'warranty', type: 'noul', value: { noul: 0.9 }, by: 'jev', model: 'jev-1.14.0', status: 'ok' });
    const sample = J.calibrationSample(answers, 20);
    check('20 Jev answers are picked, the same ones each time', sample.length === 20 && J.calibrationSample(answers, 20).map((a) => a.site).join() === sample.map((a) => a.site).join());
    const blind = (wrong) => Object.fromEntries(sample.map((a, i) => [a.site + '#1#warranty', i < wrong ? 0.1 : 0.8]));
    const two = J.compareCalibration(sample, QS, blind(2));
    check('2 disagreements: trusted', two.trusted && two.disagreements === 2);
    const three = J.compareCalibration(sample, QS, blind(3));
    check('3 disagreements: not trusted', !three.trusted && three.disagreements === 3);
    const partial = blind(0); delete partial[sample[0].site + '#1#warranty'];
    check('a missing blind answer: not trusted', !J.compareCalibration(sample, QS, partial).trusted);
  });

  /* ---------- Gap analysis ---------- */
  const comps = { competitors: [
    { id: 'a', name: 'Rival A', kind: 'local', website: 'https://a.example/' },
    { id: 'b', name: 'Rival B', kind: 'local', website: 'https://b.example/' },
    { id: 'c', name: 'Rival C', kind: 'local', website: 'https://c.example/' },
    { id: 'd', name: 'Rival D', kind: 'local', website: 'https://d.example/' },
    { id: 'e', name: 'Rival E', kind: 'local', website: null },
    { id: 'x', name: 'Far Away', kind: 'exemplar', website: 'https://x.example/' }
  ] };
  const site = (id, features, metrics) => ({ id, features, metrics: Object.assign({ homeKB: 1000 }, metrics), pages: [{ kind: 'home' }] });
  const measurements = { sites: [
    site('a', { tapToCall: true, whatsapp: false }, { homeKB: 3000 }),
    site('b', { tapToCall: true, whatsapp: false }, { homeKB: 2500 }),
    site('c', { tapToCall: true, whatsapp: true }, { homeKB: 400 }),
    site('d', { tapToCall: false, whatsapp: false }, {}),
    site('x', { tapToCall: true, whatsapp: true }, { homeKB: 300 }),
    site('ours', { tapToCall: false, whatsapp: false }, { homeKB: 900 })
  ] };
  const QG = [{ id: 'warranty', type: 'noul', instructions: 'Warranty mentioned?' }, { id: 'booking', type: 'noul', instructions: 'Book online here?' }, { id: 'depth', type: 'score', instructions: 'How complete?', criteria: ['0', '1', '2', '3'] }];
  const ans = (s, q, value, by) => ({ site: s, page: 1, question: q, type: q === 'depth' ? 'score' : 'noul', value, by: by || 'claude', status: 'ok' });
  const answers = [
    ans('a', 'warranty', { noul: 0.1 }), ans('b', 'warranty', { noul: 0.9 }), ans('c', 'warranty', { noul: 0.1 }), ans('d', 'warranty', { noul: 0.1 }), ans('ours', 'warranty', { noul: 0.1 }),
    ans('a', 'booking', { noul: 0.9 }), ans('ours', 'booking', { noul: 0.1 }),
    ans('a', 'depth', { score: 3, confidence: 0.9 }), ans('ours', 'depth', { score: 1, confidence: 0.9 }),
    ans('b', 'depth', { score: 3, confidence: 0.9 }, 'jev')
  ];
  const weights = { features: [
    { id: 'tapToCall', label: 'Tap to call', from: 'measure', value: 3, effort: 1, list: 'A' },
    { id: 'whatsapp', label: 'WhatsApp', from: 'measure', value: 2, effort: 1, list: 'A', themes: ['messages'] },
    { id: 'warranty', label: 'Warranty', from: 'question', question: 'warranty', value: 3, effort: 1, list: 'B', ask: 'Do you give a warranty?' },
    { id: 'lightPage', label: 'Light page', from: 'metric', metric: 'homeKB', limit: 1500, better: 'lower', factor: 0.5, value: 2, effort: 2, list: 'A' },
    { id: 'depth', label: 'Price depth', from: 'question', question: 'depth', hasAt: 1, value: 3, effort: 2, list: 'B' },
    { id: 'booking', label: 'Online booking', from: 'question', question: 'booking', skip: 'Core does not store bookings', needs: 'stored customer data' }
  ], ownerJobs: ['Verify the profile'] };
  await section('Gap analysis', () => {
    check('weights are valid', G.validateWeights(weights, new Set(QG.map((q) => q.id))).length === 0);
    check('bad weights are refused', G.validateWeights({ features: [{ id: 'q', label: 'Q', from: 'question', question: 'nope', value: 4, effort: 1, list: 'Z' }] }, new Set()).length === 3);
    const g = G.analyse({ competitors: comps, measurements, answers, questions: QG, weights, reviews: [] });
    const row = (id) => g.rows.find((r) => r.id === id);
    check('denominator: local rivals with a measured website (4 of 5)', row('tapToCall').of === 4 && g.rivals.noWebsite.join() === 'e');
    check('MUST HAVE: 3 of 4 rivals have tap-to-call and we don\'t', row('tapToCall').group === 'MUST HAVE' && row('tapToCall').count === 3);
    check('OPENING: customers want a warranty (value 3), 1 of 4 rivals say so', row('warranty').group === 'OPENING');
    check('SKIP: WhatsApp has value 2 and no review mentions', row('whatsapp').group === 'SKIP' && /no sign/.test(row('whatsapp').reason));
    check('MATCH: an exemplar\'s page is under half our weight', row('lightPage').group === 'MATCH' && row('lightPage').better.includes('x') && row('lightPage').better.includes('c'));
    check('MATCH: a rival scores a level or more above us', row('depth').group === 'MATCH' && row('depth').better.join() === 'a');
    check('Jev answers are not used until the blind check passes', row('depth').rivals.b.has === null && G.analyse({ competitors: comps, measurements, answers, questions: QG, weights, reviews: [], trustJev: true }).rows.find((r) => r.id === 'depth').rivals.b.score === 3);
    check('SKIP with STOP: a rival strength needs stored customer data', row('booking').group === 'SKIP' && g.stops.length === 1 && g.stops[0].id === 'booking');
    check('a rival with no website counts as not having it', row('tapToCall').rivals.e.has === false && row('tapToCall').rivals.e.noSite);
    const withReviews = G.analyse({ competitors: comps, measurements, answers, questions: QG, weights, reviews: [{ theme: 'messages', kind: 'complaint', count: 4 }] });
    check('a review tally theme makes a feature wanted (WhatsApp moves to OPENING)', withReviews.rows.find((r) => r.id === 'whatsapp').group === 'OPENING');
    const order = G.analyse({ competitors: comps, measurements: { sites: measurements.sites.map((s) => (s.id === 'ours' ? site('ours', { tapToCall: false, whatsapp: false }, { homeKB: 9000 }) : s)) }, answers, questions: QG, weights: { features: weights.features.concat([{ id: 'z', label: 'Z', from: 'measure', measure: 'tapToCall', value: 3, effort: 3, list: 'A' }]) }, reviews: [] });
    check('groups are ordered by value / effort', order.groups['MUST HAVE'].map((r) => r.id).join() === 'tapToCall,z', order.groups['MUST HAVE'].map((r) => r.id));
    const reweighted = JSON.parse(JSON.stringify(weights)); reweighted.features[1].value = 3;
    check('changing weights.json changes the result with no new judging', G.analyse({ competitors: comps, measurements, answers, questions: QG, weights: reweighted, reviews: [] }).rows.find((r) => r.id === 'whatsapp').group === 'OPENING');
    const md = R.render({ analysis: g, competitors: comps, measurements, copy: { clean: true, nameHits: [], runs: [], superlatives: [] }, positions: [{ date: '2026-12-09', search: 'repairs testford', shop: 'Rival A', position: 1 }], reviewsGiven: false, judgeNote: 'Judged by Claude.', area: 'testford', date: '2026-12-09', ownerJobs: weights.ownerJobs });
    check('GAPS.md has the scorecard, each rival and lists A to D', ['## Scorecard', '## Each rival', '## A. Changes to the skeleton', '## B. Questions for the shop owner', '## C. Owner jobs off the website', '## D. Ideas rejected'].every((h) => md.includes(h)));
    check('GAPS.md puts owner claims in B and skeleton changes in A', /## A\.[\s\S]*Tap to call[\s\S]*## B\.[\s\S]*Warranty[\s\S]*Ask: Do you give a warranty\?/.test(md));
    check('GAPS.md starts with a stop when a rival strength needs stored data', md.includes('## Stop: needs a decision first'));
    check('GAPS.md never promises a search position', md.includes('Nothing here promises a search position') && !/guarantee[sd]? (a |the )?(top|first|position)/i.test(md));
  });

  /* ---------- Input files ---------- */
  await section('Input files', () => {
    check('competitors.json is checked', F.validateCompetitors({ competitors: [{ id: 'ours', name: 'x', kind: 'local', website: 'ftp://x' }] }).errors.length >= 2);
    check('4 to 6 local rivals and 2 exemplars are advised', F.validateCompetitors(comps).warnings.length === 0 && F.validateCompetitors({ competitors: comps.competitors.slice(0, 2) }).warnings.length === 1);
    const rows = F.parseCsv('date,search,shop,position\n2026-12-09,"phone repair, sampletown",Rival A,1\n');
    check('CSV with quoted commas', rows[0].search === 'phone repair, sampletown' && rows[0].position === '1');
    const dir = path.join(OUT, 'research-unit');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'reviews.csv'), 'theme,kind,count\nwarranty,praise,3\n"They fixed my phone in ten minutes and were really friendly about it",praise,1\nprice,maybe,x\n');
    const rv = F.readReviews(path.join(dir, 'reviews.csv'));
    check('review tally: short themes only, praise or complaint, whole counts', rv.errors.length === 3 && rv.rows[0].count === 3, rv.errors);
  });

  /* ---------- No build depends on research/ ---------- */
  await section('Builds do not depend on research/', () => {
    const files = [];
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(js|json|html|css)$/.test(e.name)) files.push(p); });
    walk(path.join(ROOT, 'core'));
    const hits = files.filter((f) => /research/i.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(ROOT, f));
    check('nothing in core/ mentions research', hits.length === 0, hits);
    const sk = path.join(OUT, 'NoResearchSkeleton');
    fs.rmSync(sk, { recursive: true, force: true });
    fs.cpSync(path.join(ROOT, 'core'), path.join(sk, 'core'), { recursive: true });
    fs.cpSync(path.join(ROOT, 'core', 'starter'), sk, { recursive: true });
    check('the copied skeleton has no research/ folder', !fs.existsSync(path.join(sk, 'research')));
    let code = 0, out = '';
    try { out = execFileSync(process.execPath, ['build.js', 'sample-shop', '--preview'], { cwd: sk, encoding: 'utf8' }); } catch (e) { code = e.status; out = String(e.stdout) + String(e.stderr); }
    check('a preview builds with research/ missing', code === 0 && fs.existsSync(path.join(sk, 'dist', 'preview', 'sample-shop', 'index.html')), out);
    // A live build fails on the sample data either way; it must fail for that reason, not a missing module.
    try { execFileSync(process.execPath, ['build.js', 'sample-shop'], { cwd: sk, encoding: 'utf8', stdio: 'pipe' }); code = 0; out = ''; } catch (e) { code = e.status; out = String(e.stdout) + String(e.stderr); }
    check('a live build runs with research/ missing (and refuses only the sample data)', code === 1 && !/Cannot find module/.test(out) && /sample/i.test(out), out.slice(0, 300));
  });

  /* ---------- BUILD-A-SKELETON.md numbering ---------- */
  await section('BUILD-A-SKELETON.md steps', () => {
    const md = fs.readFileSync(path.join(ROOT, 'BUILD-A-SKELETON.md'), 'utf8');
    const steps = Array.from(md.matchAll(/^## (\d+)\. (.+)$/gm)).map((m) => ({ n: Number(m[1]), title: m[2] }));
    check('steps are numbered 1, 2, 3 ... in order', steps.every((s, i) => s.n === i + 1), steps.map((s) => s.n));
    const title = (n) => (steps.find((s) => s.n === n) || {}).title || '';
    check('research comes after "Copy the starter" and before "Add the trade"', /Copy the starter/.test(title(4)) && /competitor/i.test(title(5)) && /Add the trade/.test(title(6)));
    const refs = Array.from(md.matchAll(/step (\d+)/gi)).map((m) => Number(m[1]));
    check('every "step N" points at a step that exists', refs.length > 0 && refs.every((n) => steps.some((s) => s.n === n)), refs);
    check('"the step N list" points at the Report step', Array.from(md.matchAll(/step (\d+) list/gi)).every((m) => /Report/.test(title(Number(m[1])))));
    check('"(BUILD-A-SKELETON step N)" in knowledge points at the rules step', Array.from(fs.readFileSync(path.join(ROOT, 'knowledge', 'honesty-and-law.md'), 'utf8').matchAll(/BUILD-A-SKELETON step (\d+)/g)).every((m) => /rules/i.test(title(Number(m[1])))));
  });

  const failed = results.filter((r) => !r.ok);
  console.log('\nResearch unit: ' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed');
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'research-unit-results.json'), JSON.stringify(results, null, 2));
  process.exitCode = failed.length ? 1 : 0;
})();
