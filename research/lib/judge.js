'use strict';
/* The judging step. Two judges write the same answers.json:
   - Jev (when a key is given), for rival pages only
   - Claude, through to-judge.json -> claude-answers.json, for everything else
     (our own pages always, every page when there is no key, and any Jev
     answer that is unsure)
   Counting, sums and comparisons happen in code (gaps.js), never in a judge. */
const fs = require('fs');
const path = require('path');
const jev = require('./jev');

const TYPES = ['noul', 'choice', 'score'];

function validateQuestions(list, from) {
  const errors = [];
  const ids = new Set();
  for (const q of list) {
    const where = (from ? from + ': ' : '') + 'question "' + (q && q.id) + '"';
    if (!q || typeof q.id !== 'string' || !/^[a-z0-9-]+$/.test(q.id)) { errors.push(where + ' needs an id of a-z, 0-9 and -'); continue; }
    if (ids.has(q.id)) errors.push(where + ' is listed twice');
    ids.add(q.id);
    if (!TYPES.includes(q.type)) errors.push(where + ' has type "' + q.type + '"; use noul, choice or score');
    if (typeof q.instructions !== 'string' || q.instructions.length < 10) errors.push(where + ' needs instructions');
    if (q.type === 'choice' && (!q.criteria || typeof q.criteria !== 'object' || Array.isArray(q.criteria) || Object.keys(q.criteria).length < 2)) errors.push(where + ': a choice needs criteria with two or more options');
    if (q.type === 'score' && (!Array.isArray(q.criteria) || q.criteria.length < 2 || q.criteria.length > 10)) errors.push(where + ': a score needs 2 to 10 levels in criteria');
    if (q.pages !== undefined && !Array.isArray(q.pages)) errors.push(where + ': pages must be a list of page kinds');
  }
  return errors;
}

/* General questions from OuterSkeleton plus the trade's own. */
function loadQuestions(outerResearchDir, skeletonResearchDir) {
  const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).questions || [] : []);
  const general = read(path.join(outerResearchDir, 'questions.json')).map((q) => Object.assign({ scope: 'general' }, q));
  const trade = skeletonResearchDir ? read(path.join(skeletonResearchDir, 'questions.json')).map((q) => Object.assign({ scope: 'trade' }, q)) : [];
  const all = general.concat(trade);
  const errors = validateQuestions(all);
  if (errors.length) throw new Error('questions.json problems:\n  - ' + errors.join('\n  - '));
  return all;
}

const pageKey = (site, index) => site + '#' + index;

/* One entry per measured page that has saved text, with the questions for its kind. */
function pagesToJudge(measurements, questions) {
  const out = [];
  for (const s of measurements.sites) {
    (s.pages || []).forEach((p, i) => {
      if (p.error || !p.textFile) return;
      const qs = questions.filter((q) => !q.pages || q.pages.includes(p.kind));
      if (qs.length) out.push({ key: pageKey(s.id, i + 1), site: s.id, own: !!s.own, index: i + 1, kind: p.kind, url: p.finalUrl || p.url, textFile: p.textFile, questions: qs });
    });
  }
  return out;
}

/* Unsure: noul between 0.3 and 0.7, or confidence under 0.5. */
function unsure(type, v) {
  if (!v || typeof v !== 'object') return true;
  if (type === 'noul') return v.noul > 0.3 && v.noul < 0.7;
  return typeof v.confidence !== 'number' || v.confidence < 0.5;
}

/* Claude's answers may be short: a number for noul or score, a string for
   choice, or "unknown". Full objects are accepted too. */
function readClaudeValue(q, v) {
  if (v === 'unknown') return 'unknown';
  if (q.type === 'noul') {
    const n = typeof v === 'number' ? v : v && v.noul;
    if (typeof n !== 'number' || n < 0 || n > 1) throw new Error('"' + q.id + '": noul must be 0..1 or "unknown"');
    return { noul: n };
  }
  if (q.type === 'choice') {
    const c = typeof v === 'string' ? v : v && v.choice;
    if (!Object.prototype.hasOwnProperty.call(q.criteria, c)) throw new Error('"' + q.id + '": choice must be one of ' + Object.keys(q.criteria).join(', '));
    return { choice: c, confidence: v && typeof v.confidence === 'number' ? v.confidence : 0.9 };
  }
  const s = typeof v === 'number' ? v : v && v.score;
  if (typeof s !== 'number' || s < 0 || s > q.criteria.length - 1) throw new Error('"' + q.id + '": score must be 0..' + (q.criteria.length - 1));
  return { score: s, confidence: v && typeof v.confidence === 'number' ? v.confidence : 0.9 };
}

function entry(page, q, value, by, extra) {
  const status = value === 'unknown' ? 'unknown' : (unsure(q.type, value) ? 'unsure' : 'ok');
  return Object.assign({ site: page.site, page: page.index, kind: page.kind, url: page.url, question: q.id, type: q.type, value: value === 'unknown' ? null : value, by, status }, extra || {});
}

/* Runs Jev over rival pages (if a key is given) and returns
   { answers, toJudge, log }. Our own pages never go to Jev. */
async function runJudges({ pages, key, model, fetch: fetchFn, readText, onLog }) {
  const answers = [];
  const toJudge = [];
  const log = [];
  const say = (m) => { log.push(m); if (onLog) onLog(m); };
  for (const p of pages) {
    if (!key || p.own) {
      toJudge.push({ key: p.key, site: p.site, kind: p.kind, url: p.url, textFile: p.textFile, reason: p.own ? 'our own page (never sent to Jev)' : 'no TYPESAFE_API_KEY', questions: p.questions });
      continue;
    }
    let r;
    try {
      r = await jev.ask({ key, model, text: readText(p.textFile), questions: p.questions, fetch: fetchFn });
    } catch (e) {
      say('Jev failed on ' + p.key + ': ' + e.message + '. Sent to Claude instead.');
      toJudge.push({ key: p.key, site: p.site, kind: p.kind, url: p.url, textFile: p.textFile, reason: 'Jev failed', questions: p.questions });
      continue;
    }
    say('Jev answered ' + p.key + ' with model ' + r.model);
    const review = [];
    for (const q of p.questions) {
      const e = entry(p, q, r.answers[q.id], 'jev', { model: r.model });
      answers.push(e);
      if (e.status === 'unsure') review.push(q);
    }
    if (review.length) toJudge.push({ key: p.key, site: p.site, kind: p.kind, url: p.url, textFile: p.textFile, reason: 'Jev was unsure: read the page', questions: review });
  }
  return { answers, toJudge, log };
}

/* Merges claude-answers.json ({ "<site#page>": { "<question>": value } })
   into the answers list. Claude's answer replaces an unsure Jev answer and
   keeps the Jev value alongside for the record. Returns { answers, errors, missing }. */
function mergeClaude(answers, toJudge, claude) {
  const errors = [];
  const missing = [];
  const out = answers.slice();
  for (const t of toJudge) {
    const given = claude[t.key] || {};
    for (const q of t.questions) {
      if (!(q.id in given)) { missing.push(t.key + ' ' + q.id); continue; }
      let v;
      try { v = readClaudeValue(q, given[q.id]); } catch (e) { errors.push(t.key + ' ' + e.message); continue; }
      const page = { site: t.site, index: Number(t.key.split('#')[1]), kind: t.kind, url: t.url };
      const i = out.findIndex((a) => a.site === page.site && a.page === page.index && a.question === q.id);
      const prior = i >= 0 ? out[i] : null;
      const e = entry(page, q, v, prior ? 'claude-review' : 'claude', prior ? { jev: prior.value, model: prior.model } : {});
      if (e.status === 'unsure') { e.status = 'unknown'; e.value = null; e.note = 'still unsure after reading the page'; }
      if (i >= 0) out[i] = e; else out.push(e);
    }
  }
  return { answers: out, errors, missing };
}

/* ---------- Calibration: 20 Jev answers checked blind by Claude ---------- */
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; }

function calibrationSample(answers, n) {
  return answers.filter((a) => a.by === 'jev')
    .map((a) => ({ a, h: hash(a.site + '#' + a.page + '#' + a.question) }))
    .sort((x, y) => x.h - y.h).slice(0, n || 20).map((x) => x.a);
}

function agree(type, a, b) {
  if (!a || !b) return false;
  if (type === 'noul') return (a.noul >= 0.5) === (b.noul >= 0.5);
  if (type === 'choice') return a.choice === b.choice;
  return Math.round(a.score) === Math.round(b.score);
}

/* Compares Claude's blind answers with Jev's. More than 2 disagreements
   means Jev is not trusted for this model. */
function compareCalibration(sample, questions, claude) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const details = [];
  for (const a of sample) {
    const key = a.site + '#' + a.page + '#' + a.question;
    const q = byId.get(a.question);
    let mine = null;
    try { mine = claude[key] === undefined ? null : readClaudeValue(q, claude[key]); } catch (e) { mine = null; }
    if (mine === null) { details.push({ key, missing: true }); continue; }
    const ok = mine !== 'unknown' && agree(a.type, a.value, mine);
    details.push({ key, jev: a.value, claude: mine, agree: ok });
  }
  const answered = details.filter((d) => !d.missing);
  const disagreements = answered.filter((d) => !d.agree).length;
  return { compared: answered.length, disagreements, trusted: answered.length >= sample.length && disagreements <= 2, details };
}

module.exports = { TYPES, validateQuestions, loadQuestions, pagesToJudge, unsure, readClaudeValue, runJudges, mergeClaude, calibrationSample, compareCalibration, agree, pageKey };
