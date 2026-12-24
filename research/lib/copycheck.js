'use strict';
/* Checks our built pages against what we saw on rival sites:
   - a rival's name anywhere in our pages
   - any run of 8 or more words that also appears on a rival page
     (runs made only of days, times and numbers are ignored: every shop with
     opening hours shares them)
   - claims to be best, cheapest or fastest
   Reports matches; it does not change anything. */
const fs = require('fs');
const T = require('./text');

const RUN = 8;

function ourText(html) {
  const title = (/<title>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '';
  const desc = (/<meta name="description" content="([^"]*)"/i.exec(html) || [])[1] || '';
  return [T.decode(title), T.decode(desc), T.htmlToText(html, { dropClass: 'preview-strip' })].join('\n');
}

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/* ours: [{ file, text }], rivals: [{ site, name, texts: [string] }] */
function check(ours, rivals) {
  const nameHits = [];
  const runs = [];
  const superlatives = [];
  const rivalShingles = rivals.map((r) => ({ site: r.site, set: T.shingles(r.texts.flatMap((t) => T.words(t).concat(['\u0000'])), RUN) }));
  for (const o of ours) {
    for (const r of rivals) {
      const name = String(r.name || '').trim();
      if (name.length < 4) continue;
      const re = new RegExp('(^|[^a-z0-9])' + escapeRe(name).replace(/\s+/g, '\\s+') + '($|[^a-z0-9])', 'i');
      if (re.test(o.text)) nameHits.push({ file: o.file, rival: r.site, name });
    }
    const sup = T.RE.superlative.exec(o.text);
    if (sup) superlatives.push({ file: o.file, word: sup[0] });
    const w = T.words(o.text);
    for (const rs of rivalShingles) {
      let i = 0;
      while (i + RUN <= w.length) {
        if (rs.set.has(w.slice(i, i + RUN).join(' '))) {
          let end = i + RUN;
          while (end < w.length && rs.set.has(w.slice(end - RUN + 1, end + 1).join(' '))) end++;
          runs.push({ file: o.file, rival: rs.site, words: end - i, run: w.slice(i, end).join(' ') });
          i = end;
        } else i++;
      }
    }
  }
  return { nameHits, runs, superlatives, clean: !nameHits.length && !runs.length && !superlatives.length };
}

function readOurs(files) {
  return files.filter((f) => fs.existsSync(f)).map((f) => ({ file: f, text: ourText(fs.readFileSync(f, 'utf8')) }));
}

module.exports = { check, readOurs, ourText, RUN };
