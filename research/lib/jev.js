'use strict';
/* Client for Typesafe's Jev (typed questions about a piece of text).
   Request shape checked on 2026-12-09 at https://docs.typesafe.ai/api/system-one.md
   and https://api.typesafe.ai/openapi.json:
     POST https://api.typesafe.ai/v1/systemone
     Authorization: Bearer <key>
     { "model": "...", "state": "...", "questions": { "<id>": { "type", "instructions", "criteria" } } }
   Answers: noul -> { noul }, choice -> { choice, confidence, probabilities },
            score -> { score, confidence, legend, probabilities }. Noul has no confidence.
   The key is passed in by the caller and never written, logged or returned. */

const ENDPOINT = 'https://api.typesafe.ai/v1/systemone';
const MODEL = 'jev-1.14.0'; // pinned; the response's "model" field is logged with every answer
const MAX_STATE_CHARS = 60000; // well under the documented 32k-token per-question limit for typical page text

function toJevQuestion(q) {
  const out = { type: q.type, instructions: q.instructions };
  if (q.criteria !== undefined) out.criteria = q.criteria;
  return out;
}

function readAnswer(q, a) {
  if (!a || a.type !== q.type) throw new Error('answer for "' + q.id + '" is missing or the wrong type');
  if (q.type === 'noul') {
    if (typeof a.noul !== 'number' || a.noul < 0 || a.noul > 1) throw new Error('noul for "' + q.id + '" is not 0..1');
    return { noul: a.noul };
  }
  if (typeof a.confidence !== 'number') throw new Error('no confidence for "' + q.id + '"');
  if (q.type === 'choice') {
    if (!Object.prototype.hasOwnProperty.call(q.criteria, a.choice)) throw new Error('choice for "' + q.id + '" is not one of the criteria');
    return { choice: a.choice, confidence: a.confidence };
  }
  if (typeof a.score !== 'number') throw new Error('score for "' + q.id + '" is not a number');
  return { score: a.score, confidence: a.confidence };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* Ask Jev every question about one page's text.
   Returns { model, answers: { id: value }, usage }. */
async function ask({ key, text, questions, model, fetch: fetchFn, retries, waitMs }) {
  if (!key) throw new Error('no Jev key');
  const f = fetchFn || fetch;
  const body = JSON.stringify({
    model: model || MODEL,
    state: String(text || '').slice(0, MAX_STATE_CHARS),
    questions: Object.fromEntries(questions.map((q) => [q.id, toJevQuestion(q)]))
  });
  let lastErr = null;
  for (let attempt = 0; attempt <= (retries === undefined ? 3 : retries); attempt++) {
    if (attempt) await sleep((waitMs === undefined ? 2000 : waitMs) * 2 ** (attempt - 1));
    let res;
    try {
      res = await f(ENDPOINT, { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(60000) });
    } catch (e) { lastErr = new Error('Jev request failed: ' + e.message); continue; }
    if (res.status === 429 || res.status === 529) { lastErr = new Error('Jev busy (' + res.status + ')'); continue; }
    if (res.status !== 200) {
      const detail = await res.text().catch(() => '');
      throw new Error('Jev returned ' + res.status + ': ' + detail.replace(/\s+/g, ' ').slice(0, 200));
    }
    const data = await res.json();
    const answers = {};
    for (const q of questions) answers[q.id] = readAnswer(q, data.answers && data.answers[q.id]);
    return { model: String(data.model || ''), answers, usage: data.usage || null };
  }
  throw lastErr;
}

module.exports = { ask, ENDPOINT, MODEL, readAnswer, toJevQuestion };
