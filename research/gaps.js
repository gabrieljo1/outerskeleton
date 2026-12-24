#!/usr/bin/env node
/* Gap analysis and report. Re-run any time weights.json changes: nothing is
   judged again.
   Usage: node research/gaps.js --skeleton <path> --area <area>
   Reads  competitors.json, measurements.json, answers.json, positions.csv,
          reviews.csv (optional), weights.json (OuterSkeleton + the trade's)
   Writes gaps.json and GAPS.md */
'use strict';
const fs = require('fs');
const path = require('path');
const F = require('./lib/files');
const J = require('./lib/judge');
const G = require('./lib/gaps');
const C = require('./lib/copycheck');
const R = require('./lib/report');

function ourBuiltPages(skeleton, shop) {
  const site = path.join(skeleton, 'dist', 'preview', shop);
  const print = path.join(skeleton, 'dist', 'preview', shop + '-print');
  return [path.join(site, 'index.html'), path.join(site, 'privacy.html'), path.join(print, 'poster.html'), path.join(print, 'review-card.html')];
}

function rivalTexts(P, comps, measurements) {
  return comps.competitors.map((c) => {
    const s = measurements.sites.find((x) => x.id === c.id);
    const texts = s && s.pages ? s.pages.filter((p) => p.textFile && fs.existsSync(path.join(P.dir, p.textFile))).map((p) => fs.readFileSync(path.join(P.dir, p.textFile), 'utf8')) : [];
    return { site: c.id, name: c.name, texts };
  });
}

function runCopyCheck(P, comps, measurements) {
  const ours = measurements.sites.find((s) => s.id === 'ours');
  if (!ours) return null;
  const files = C.readOurs(ourBuiltPages(P.skeleton, ours.shop));
  if (!files.length) return null;
  const r = C.check(files, rivalTexts(P, comps, measurements));
  const rel = (f) => path.relative(P.skeleton, f).split(path.sep).join('/');
  r.nameHits.forEach((h) => { h.file = rel(h.file); });
  r.runs.forEach((h) => { h.file = rel(h.file); });
  r.superlatives.forEach((h) => { h.file = rel(h.file); });
  return r;
}

async function main(argv) {
  const a = F.args(argv);
  const P = F.areaPaths(a.skeleton, a.area);
  const comps = F.readJson(P.competitors, null);
  const measurements = F.readJson(P.measurements, null);
  if (!comps || !measurements) throw new Error('Needs competitors.json and measurements.json in ' + P.dir);
  const questions = J.loadQuestions(F.OUTER_RESEARCH, P.research);
  const weights = F.loadWeights(P.research);
  const werr = G.validateWeights(weights, new Set(questions.map((q) => q.id)));
  if (werr.length) throw new Error('weights.json:\n  - ' + werr.join('\n  - '));
  const reviews = F.readReviews(P.reviews);
  if (reviews.errors.length) throw new Error(reviews.errors.join('\n'));
  const ans = F.readJson(P.answers, { answers: [], judges: { jev: { used: false } } });

  const jevModels = Array.from(new Set(ans.answers.filter((x) => x.by === 'jev' || x.by === 'claude-review').map((x) => x.model).filter(Boolean)));
  const cal = F.readJson(P.calibration, {});
  const trustJev = jevModels.length > 0 && jevModels.every((m) => cal[m] && cal[m].trusted);
  let judgeNote;
  if (!jevModels.length) judgeNote = 'Judged by Claude (no Jev key was set).';
  else if (trustJev) judgeNote = 'Rival pages judged by Jev (' + jevModels.join(', ') + ', passed the 20-answer blind check); our pages and unsure answers by Claude.';
  else judgeNote = 'Jev answers (' + jevModels.join(', ') + ') are NOT used: the 20-answer blind check has not passed. Those cells show "?".';
  if (ans.pending) judgeNote += ' ' + ans.pending + ' answers are still waiting for Claude and count as unknown.';

  const analysis = G.analyse({ competitors: comps, measurements, answers: ans.answers, questions, weights, reviews: reviews.rows, trustJev });
  const copy = runCopyCheck(P, comps, measurements);
  const date = new Date().toISOString().slice(0, 10);
  F.writeJson(P.gaps, { generatedAt: new Date().toISOString(), trustJev, groups: Object.fromEntries(Object.entries(analysis.groups).map(([g, rows]) => [g, rows.map((r) => ({ id: r.id, label: r.label, list: r.list, value: r.value, effort: r.effort, priority: r.priority, count: r.count, of: r.of, reason: r.reason }))])), stops: analysis.stops.map((r) => r.id), copy });
  const md = R.render({ analysis, competitors: comps, measurements, copy, positions: F.readPositions(P.positions), reviewsGiven: reviews.rows.length > 0, judgeNote, area: a.area, trade: comps.trade, date, ownerJobs: weights.ownerJobs, history: (measurements.oursHistory || []).length > 1 ? measurements.oursHistory : null });
  fs.writeFileSync(P.report, md);
  for (const g of ['MUST HAVE', 'OPENING', 'MATCH', 'SKIP']) console.log(g + ': ' + (analysis.groups[g].map((r) => r.id).join(', ') || '-'));
  if (analysis.stops.length) console.log('STOP: a rival strength needs ' + analysis.stops.map((r) => r.needs).join(', ') + '. Listed in GAPS.md; ask before going on.');
  if (copy && !copy.clean) console.log('COPY CHECK: ' + copy.nameHits.length + ' rival names, ' + copy.runs.length + ' shared runs, ' + copy.superlatives.length + ' claim words. See GAPS.md.');
  console.log('Wrote ' + path.relative(process.cwd(), P.report));
  return 0;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 1; });
}
module.exports = { main, runCopyCheck, ourBuiltPages };
