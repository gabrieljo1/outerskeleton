'use strict';
/* Every value from shop.json or trade.json goes through one of these before it
   reaches the page. Source: OWASP XSS Prevention Cheat Sheet (HTML entity
   encoding for body text, quoted and encoded attribute values). */

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

/* JSON placed inside <script type="application/ld+json">. Escapes the
   characters that could end the script element or break the line. */
function jsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/* A URL for an href. Only http(s), tel, mailto and in-page/relative links
   are allowed; anything else (javascript:, data:, vbscript:) becomes '#'. */
function safeHref(url) {
  const s = String(url == null ? '' : url).trim();
  if (/^(https?:|tel:|mailto:)/i.test(s)) return esc(s);
  if (/^(#|\.\/|[a-z0-9_-]+\.html|photos\/)/i.test(s) && !/^[a-z][a-z0-9+.-]*:/i.test(s)) return esc(s);
  return '#';
}

module.exports = { esc, jsonForScript, safeHref };
