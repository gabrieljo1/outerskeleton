'use strict';
/* Last checks on the finished HTML, after rendering and before writing:
   - outbound links go only to the approved list
   - nothing is loaded from another site (src, CSS url())
   - nothing that looks like a secret key ended up in the page
   - no inline event handlers or style attributes (the CSP would block them). */
const crypto = require('crypto');

const SECRET = /(sk_(live|test)_[0-9a-z]{8,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|ghp_[0-9A-Za-z]{20,}|AIza[0-9A-Za-z_-]{30,})/;

/* mapLinks: which map sites the trade links to (trade.json "mapLinks"). */
function approvedLink(url, allow, mapLinks) {
  const maps = mapLinks || ['google', 'apple'];
  if (/^(#|tel:|mailto:)/i.test(url)) return true;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) return true; // relative link to a file in this site
  let u;
  try { u = new URL(url); } catch (e) { return false; }
  if (u.protocol !== 'https:') return false;
  const host = u.hostname.toLowerCase();
  if (host === 'wa.me') return true;
  if (host === 'www.google.com' && u.pathname.startsWith('/maps/') && maps.includes('google')) return true;
  if (host === 'maps.apple.com' && maps.includes('apple')) return true;
  return allow.includes(host);
}

function check(html, opts) {
  const errors = [];
  const allow = (opts.allowHosts || []).map((h) => h.toLowerCase());
  const attr = /\s(href|src|action|srcset|xlink:href|poster|data)\s*=\s*"([^"]*)"/gi;
  let m;
  while ((m = attr.exec(html))) {
    const name = m[1].toLowerCase();
    const value = m[2].replace(/&amp;/g, '&');
    if (name === 'href' || name === 'xlink:href') {
      if (!approvedLink(value, allow, opts.mapLinks)) errors.push('link not on the approved list: ' + value);
    } else if (name === 'action') {
      if (!/^https:\/\/wa\.me\/\d+$/.test(value)) errors.push('form action not allowed: ' + value);
    } else if (name === 'data') {
      continue;
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//')) {
      errors.push(name + ' loads from outside the site: ' + value.slice(0, 80));
    }
  }
  // Real attribute names only (escaped text such as "&lt;img onerror=" is not an attribute).
  const body = html.replace(/<script(\s[^>]*)?>[\s\S]*?<\/script>/gi, '').replace(/<style>[\s\S]*?<\/style>/gi, '');
  const tagRe = /<[a-z][a-z0-9-]*((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/gi;
  const attrRe = /\s+([^\s=>/]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g;
  let t;
  while ((t = tagRe.exec(body))) {
    let at;
    attrRe.lastIndex = 0;
    while ((at = attrRe.exec(t[1]))) {
      const name = at[1].toLowerCase();
      if (/^on/.test(name)) errors.push('inline event handler attribute found: ' + name);
      if (name === 'style') errors.push('style attribute found; the Content Security Policy would block it');
    }
  }
  const cssUrls = (html.match(/url\(\s*(?!['"]?data:)[^)]*\)/gi) || []);
  cssUrls.forEach((u) => errors.push('CSS loads from outside the page: ' + u));
  if (/<link\b(?![^>]*rel="canonical")[^>]*>/i.test(html)) errors.push('<link> element found (only rel="canonical" is allowed)');
  if (/<(iframe|object|embed)\b/i.test(html)) errors.push('iframe, object or embed found');
  if (/<script\b[^>]*\ssrc=/i.test(html)) errors.push('external script found');
  const s = SECRET.exec(html);
  if (s) errors.push('something that looks like a secret key is in the page: ' + s[0].slice(0, 12) + '...');
  return errors;
}

/* Every link a visitor can follow (href and form action), with &amp; decoded.
   <link> elements (the canonical link) are left out. For trade/check.js. */
function linksIn(html) {
  const out = [];
  const re = /\s(href|action|xlink:href)\s*=\s*"([^"]*)"/gi;
  const body = html.replace(/<link\b[^>]*>/gi, '');
  let m;
  while ((m = re.exec(body))) out.push(m[2].replace(/&amp;/g, '&'));
  return out;
}

function sha256(text) {
  return "'sha256-" + crypto.createHash('sha256').update(text, 'utf8').digest('base64') + "'";
}

/* Hashes of every inline <script> (executable ones) and <style>. */
function inlineHashes(html) {
  const scripts = [];
  const styles = [];
  html.replace(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi, (all, attrs, body) => {
    if (!/type="application\/(ld\+)?json"/i.test(attrs || '')) scripts.push(sha256(body));
    return all;
  });
  html.replace(/<style>([\s\S]*?)<\/style>/gi, (all, body) => { styles.push(sha256(body)); return all; });
  return { scripts, styles };
}

function policy(hashes, forMeta) {
  const uniq = (a) => [...new Set(a)];
  const parts = [
    "default-src 'none'",
    'script-src ' + (hashes.scripts.length ? uniq(hashes.scripts).join(' ') : "'none'"),
    'style-src ' + (hashes.styles.length ? uniq(hashes.styles).join(' ') : "'none'"),
    "img-src 'self'",
    'font-src data:',
    "base-uri 'none'",
    'form-action https://wa.me'
  ];
  if (!forMeta) parts.push("frame-ancestors 'none'"); // ignored in a meta tag (OWASP CSP Cheat Sheet)
  return parts.join('; ');
}

/* Cloudflare Pages _headers file. Format and limits: developers.cloudflare.com/pages/configuration/headers/
   Header values follow the OWASP HTTP Headers Cheat Sheet. */
function headersFile(csp, preview) {
  const lines = [
    '/*',
    '  Content-Security-Policy: ' + csp,
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  X-Frame-Options: DENY',
    '  Cross-Origin-Opener-Policy: same-origin',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    '  Strict-Transport-Security: max-age=31536000'
  ];
  if (preview) lines.push('  X-Robots-Tag: noindex, nofollow');
  return lines.join('\n') + '\n';
}

module.exports = { check, approvedLink, linksIn, inlineHashes, policy, headersFile, sha256 };
