'use strict';
/* Text helpers shared by measure, copy check and the no-JavaScript view.
   Everything here is plain code: no model, no network. */

const DAYS = '(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|sday|nesday|rsday|urday)?';
const TIME = '(\\d{1,2}([:.]\\d{2})?\\s?(am|pm)|\\d{1,2}[:.]\\d{2}|noon|midnight)';
const RE = {
  price: /£\s?\d+(\.\d{2})?/g,
  hours: new RegExp('\\b' + DAYS + '\\b[^\\n]{0,40}?' + TIME, 'i'),
  postcode: /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/,
  superlative: /\b(best|cheapest|fastest|lowest[- ]priced?|number one|no\.?\s?1|#1)\b/i
};

function signals(text) {
  const t = String(text || '');
  return {
    prices: (t.match(RE.price) || []).length,
    hours: RE.hours.test(t),
    postcode: RE.postcode.test(t.toUpperCase())
  };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', pound: '£' };
function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return ENTITIES[e.toLowerCase()] !== undefined ? ENTITIES[e.toLowerCase()] : m;
  });
}

/* The text a browser would show with JavaScript off: scripts, styles and
   templates removed, <noscript> kept, tags turned into spaces. */
function htmlToText(html, opts) {
  let h = String(html || '');
  h = h.replace(/<!--[\s\S]*?-->/g, ' ');
  h = h.replace(/<(script|style|template|svg|head)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  if (opts && opts.dropClass) {
    // remove one element by class (used for the preview strip, a preview-only difference)
    const re = new RegExp('<(div|p|section)\\b[^>]*class="[^"]*\\b' + opts.dropClass + '\\b[^"]*"[^>]*>[\\s\\S]*?</\\1>', 'gi');
    h = h.replace(re, ' ');
  }
  h = h.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6]|tr|section|header|footer)>/gi, '\n');
  h = h.replace(/<[^>]+>/g, ' ');
  return decode(h).replace(/[ \t\f\v\r]+/g, ' ').replace(/\n\s*/g, '\n').trim();
}

function linksIn(html) {
  const out = [];
  const re = /<a\b[^>]*\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  let m;
  while ((m = re.exec(String(html || '')))) out.push(decode(m[2] || m[3] || m[4] || ''));
  return out;
}

/* Words for the copy check: lower case, letters, digits, £ and apostrophes. */
function words(text) {
  return String(text || '').toLowerCase().replace(/[’‘]/g, "'").match(/[a-z0-9£']+/g) || [];
}

/* Runs made only of days, times, numbers and similar are shared by every
   shop with opening hours, so they don't count as copying. */
const COMMON = /^(\d+([:.]\d+)?(am|pm)?|am|pm|to|and|closed|open|noon|midnight|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday|£\d*|from|the|a|of|on|in|-)$/;

function shingles(list, n) {
  const out = new Map();
  for (let i = 0; i + n <= list.length; i++) {
    const run = list.slice(i, i + n);
    if (run.every((w) => COMMON.test(w))) continue;
    const key = run.join(' ');
    if (!out.has(key)) out.set(key, i);
  }
  return out;
}

module.exports = { RE, signals, htmlToText, linksIn, words, shingles, decode };
