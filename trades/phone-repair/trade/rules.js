'use strict';
/* Phone repair rules the build can check. Used by trade/validate.js (on
   shop.json, before anything is built) and trade/check.js (on the
   finished pages, before anything is written). Sources are in RULES.md. */
const { esc, jsonForScript } = require('../../../core/lib/escape');

// Many repair shops also sell vapes, but a website may not advertise them
// (Tobacco and Related Products Regulations 2016, reg 43). The shop's own name
// may contain the word; nothing else on the site may.
const BANNED_WORDS = /vape|e[\s-]?liquid|nicotine/i;

// Own rule, and DMCC Act 2024 Sch 20 paras 3 and 4: no claim of being
// approved, authorised or endorsed by a brand or any other body.
const CLAIM_WORDS = /\bauthori[sz](ed|ation)\b|\b(approved|certified|official|accredited|endorsed)\s+(repair|service|partner|technician|dealer|reseller|provider|centre|center)/i;

// Consumer Rights Act 2015 ss 49 and 57: a repair must be done with reasonable
// care and skill, and the shop can't exclude that, so the site must not say it does.
const LIABILITY_WORDS = /\bno refunds?\b|\bnot (responsible|liable)\b|\bno liability\b|\bat (your|the customer'?s?) own risk\b/i;

/* Every way the shop's own name can appear in a built file. */
function nameForms(shop, shopId) {
  const n = String((shop && shop.name) || '');
  const forms = n ? [n, esc(n), encodeURIComponent(n), JSON.stringify(n).slice(1, -1), jsonForScript(n).slice(1, -1)] : [];
  if (shopId) forms.push(shopId);
  return [...new Set(forms.filter(Boolean))].sort((a, b) => b.length - a.length);
}

/* Text with the shop name, embedded fonts and CSP hashes taken out, so that
   random base64 can't trip the word check and the name is allowed. */
function scannable(text, forms) {
  let t = String(text)
    .replace(/data:[a-z0-9.+/-]+;base64,[A-Za-z0-9+/=]+/gi, ' ')
    .replace(/'sha256-[A-Za-z0-9+/=]+'/g, ' ');
  for (const f of forms) t = t.split(f).join(' ');
  return t;
}

function allowedLink(url, shop) {
  if (url.startsWith('#')) return true;
  if (/^tel:\+?\d+$/.test(url)) return true;
  // The shop's own email only: the law needs it on the site (E-Commerce
  // Regulations 2002, reg 6(1)(c)), and core shows it as a mailto: link.
  if (/^mailto:/i.test(url)) return !!(shop && shop.email) && url === 'mailto:' + shop.email;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) return /^[a-z0-9_-]+\.html$/i.test(url); // this site's own pages
  let u;
  try { u = new URL(url); } catch (e) { return false; }
  if (u.protocol !== 'https:') return false;
  if (u.hostname === 'wa.me') return true;
  if (u.hostname === 'www.google.com' && u.pathname.startsWith('/maps/')) return true;
  return !!(shop && shop.reviewUrl) && url === shop.reviewUrl;
}

/* Checks one finished file. Returns a list of problems. */
function checkFile(name, text, shop, shopId) {
  const problems = [];
  const forms = nameForms(shop, shopId);
  const scan = scannable(text, forms);
  const banned = BANNED_WORDS.exec(scan);
  if (banned) problems.push(name + ': "' + banned[0] + '" appears outside the shop name. Nothing about vapes may be on the site: ...' + scan.slice(Math.max(0, banned.index - 40), banned.index + 40).replace(/\s+/g, ' ') + '...');
  const claim = CLAIM_WORDS.exec(scan);
  if (claim) problems.push(name + ': "' + claim[0] + '" claims an approval the shop must not claim (no "authorised repairer" wording)');
  const liab = LIABILITY_WORDS.exec(scan);
  if (liab) problems.push(name + ': "' + liab[0] + '" tries to limit the legal duty to repair with reasonable care and skill (Consumer Rights Act 2015 ss 49, 57)');
  if (/\.html$/.test(name)) {
    const html = text.replace(/<link\b[^>]*rel="canonical"[^>]*>/gi, '');
    const attr = /\s(href|action|xlink:href)\s*=\s*"([^"]*)"/gi;
    let m;
    while ((m = attr.exec(html))) {
      const url = m[2].replace(/&amp;/g, '&');
      if (!allowedLink(url, shop)) problems.push(name + ': link not allowed (only WhatsApp, Google Maps, the Google review page and tel:): ' + url.slice(0, 80));
    }
    const img = /<img\b[^>]*>/gi;
    while ((m = img.exec(html))) {
      const src = (/\ssrc="([^"]*)"/.exec(m[0]) || [])[1] || '';
      const alt = (/\salt="([^"]*)"/.exec(m[0]) || [])[1] || '';
      if (!/^photos\/[a-z0-9_.-]+$/.test(src)) problems.push(name + ': image not from the shop photos: ' + src);
      if (/logo/i.test(src + ' ' + alt)) problems.push(name + ': image looks like a logo (no brand logos): ' + src);
    }
  }
  return problems;
}

/* shop.json: every text except the name. */
function walkStrings(value, where, fn) {
  if (Array.isArray(value)) value.forEach((v, i) => walkStrings(v, where + '[' + i + ']', fn));
  else if (value && typeof value === 'object') Object.keys(value).forEach((k) => walkStrings(value[k], where ? where + '.' + k : k, fn));
  else if (typeof value === 'string') fn(value, where);
}

module.exports = { BANNED_WORDS, CLAIM_WORDS, LIABILITY_WORDS, nameForms, scannable, allowedLink, checkFile, walkStrings };
