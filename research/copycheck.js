#!/usr/bin/env node
/* Checks our built preview pages for rival names, runs of 8+ words copied
   from a rival page, and best / cheapest / fastest claims.
   Usage: node research/copycheck.js --skeleton <path> --area <area>
   Exit code 1 when anything matches. */
'use strict';
const F = require('./lib/files');
const { runCopyCheck } = require('./gaps');

function main(argv) {
  const a = F.args(argv);
  const P = F.areaPaths(a.skeleton, a.area);
  const comps = F.readJson(P.competitors, null);
  const measurements = F.readJson(P.measurements, null);
  if (!comps || !measurements) throw new Error('Needs competitors.json and measurements.json in ' + P.dir);
  const r = runCopyCheck(P, comps, measurements);
  if (!r) { console.log('No built preview found: run measure.js first.'); return 1; }
  r.nameHits.forEach((h) => console.log('Rival name "' + h.name + '" in ' + h.file));
  r.runs.forEach((h) => console.log(h.words + ' words shared with ' + h.rival + ' in ' + h.file + ': "' + h.run + '"'));
  r.superlatives.forEach((h) => console.log('Claim word "' + h.word + '" in ' + h.file));
  console.log(r.clean ? 'Copy check: clean.' : 'Copy check: matches found (above).');
  return r.clean ? 0 : 1;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
module.exports = { main };
