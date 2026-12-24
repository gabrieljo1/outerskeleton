'use strict';
/* Paths and input files for one research area:
   trades/<trade>/research/<area>/ holds competitors.json, positions.csv,
   reviews.csv (optional), measurements.json, answers.json, GAPS.md and raw/. */
const fs = require('fs');
const path = require('path');

const OUTER_RESEARCH = path.join(__dirname, '..');

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) out[k] = argv[++i]; else out[k] = true;
    } else out._.push(a);
  }
  return out;
}

function areaPaths(skeleton, area) {
  if (!skeleton || !area) throw new Error('Give --skeleton <path to a trade skeleton> and --area <name>');
  if (!/^[a-z0-9-]+$/.test(area)) throw new Error('--area must be lower case letters, numbers and -');
  const sk = path.resolve(skeleton);
  if (!fs.existsSync(path.join(sk, 'build.js'))) throw new Error(sk + ' has no build.js: is it a trade skeleton?');
  const research = path.join(sk, 'research');
  const dir = path.join(research, area);
  return {
    skeleton: sk, research, dir,
    raw: path.join(dir, 'raw'),
    competitors: path.join(dir, 'competitors.json'),
    positions: path.join(dir, 'positions.csv'),
    reviews: path.join(dir, 'reviews.csv'),
    measurements: path.join(dir, 'measurements.json'),
    toJudge: path.join(dir, 'to-judge.json'),
    claude: path.join(dir, 'claude-answers.json'),
    answers: path.join(dir, 'answers.json'),
    judgeLog: path.join(dir, 'judge-log.txt'),
    calBlind: path.join(dir, 'calibration-blind.json'),
    calClaude: path.join(dir, 'calibration-claude.json'),
    calibration: path.join(research, 'jev-calibration.json'),
    gaps: path.join(dir, 'gaps.json'),
    report: path.join(dir, 'GAPS.md')
  };
}

const readJson = (f, fallback) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : fallback);
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n'); };

function validateCompetitors(c) {
  const errors = [];
  const warnings = [];
  if (!c || !Array.isArray(c.competitors)) return { errors: ['competitors.json needs a "competitors" list'], warnings };
  const ids = new Set();
  for (const x of c.competitors) {
    const w = 'competitor "' + (x && x.id) + '"';
    if (!x || !/^[a-z0-9-]+$/.test(x.id || '')) { errors.push(w + ' needs an id of a-z, 0-9 and -'); continue; }
    if (x.id === 'ours') errors.push('"ours" is kept for our own preview');
    if (ids.has(x.id)) errors.push(w + ' is listed twice');
    ids.add(x.id);
    if (!x.name) errors.push(w + ' needs a name');
    if (!['local', 'exemplar'].includes(x.kind)) errors.push(w + ': kind must be "local" or "exemplar"');
    if (x.website !== null && x.website !== undefined) {
      try { const u = new URL(x.website); if (!/^https?:$/.test(u.protocol)) throw new Error(); } catch (e) { errors.push(w + ': website must be an http(s) address or null'); }
    }
  }
  const local = c.competitors.filter((x) => x.kind === 'local').length;
  const ex = c.competitors.filter((x) => x.kind === 'exemplar').length;
  if (local < 4 || local > 6) warnings.push(local + ' local rivals listed; the method asks for 4 to 6');
  if (ex > 2) warnings.push(ex + ' exemplar sites listed; the method asks for 2');
  return { errors, warnings };
}

/* Minimal CSV: commas, double-quoted fields, a header row. */
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  const s = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const clean = rows.filter((r) => r.some((x) => x.trim() !== ''));
  if (!clean.length) return [];
  const head = clean[0].map((h) => h.trim().toLowerCase());
  return clean.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
}

function readPositions(file) {
  if (!fs.existsSync(file)) return [];
  return parseCsv(fs.readFileSync(file, 'utf8')).map((r) => ({ date: r.date, search: r.search, shop: r.shop, position: Number(r.position) }));
}

/* reviews.csv: theme, kind (praise or complaint), count. Short labels only:
   no names, no copied review text. */
function readReviews(file) {
  if (!fs.existsSync(file)) return { rows: [], errors: [] };
  const errors = [];
  const rows = [];
  parseCsv(fs.readFileSync(file, 'utf8')).forEach((r, i) => {
    const line = 'reviews.csv row ' + (i + 2);
    const count = Number(r.count);
    if (!r.theme || r.theme.length > 40) errors.push(line + ': theme must be a short label (40 characters or fewer), not review text');
    if (!['praise', 'complaint'].includes((r.kind || '').toLowerCase())) errors.push(line + ': kind must be praise or complaint');
    if (!Number.isInteger(count) || count < 0) errors.push(line + ': count must be a whole number');
    rows.push({ theme: (r.theme || '').toLowerCase(), kind: (r.kind || '').toLowerCase(), count });
  });
  return { rows, errors };
}

/* General weights from OuterSkeleton, then the trade's: a trade feature with
   the same id replaces fields of the general one. */
function loadWeights(skeletonResearch) {
  const general = readJson(path.join(OUTER_RESEARCH, 'weights.json'), { features: [] });
  const trade = skeletonResearch ? readJson(path.join(skeletonResearch, 'weights.json'), { features: [] }) : { features: [] };
  const byId = new Map(general.features.map((f) => [f.id, Object.assign({ scope: 'general' }, f)]));
  for (const f of trade.features || []) byId.set(f.id, Object.assign({}, byId.get(f.id) || { scope: 'trade' }, f));
  return {
    features: Array.from(byId.values()),
    ownerJobs: (general.ownerJobs || []).concat(trade.ownerJobs || []),
    thresholds: Object.assign({}, general.thresholds, trade.thresholds)
  };
}

module.exports = { OUTER_RESEARCH, args, areaPaths, readJson, writeJson, validateCompetitors, parseCsv, readPositions, readReviews, loadWeights };
