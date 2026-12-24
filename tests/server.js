'use strict';
/* A tiny static server for tests. Serves one built site on 127.0.0.1 and
   applies its _headers file the way Cloudflare Pages does for "/*" rules,
   so the tests run under the real Content Security Policy. */
const http = require('http');
const fs = require('fs');
const path = require('path');

const TYPES = { '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml' };

function parseHeaders(file) {
  if (!fs.existsSync(file)) return [];
  const out = [];
  let current = null;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { current = { pattern: line.trim(), headers: [] }; out.push(current); continue; }
    const i = line.indexOf(':');
    if (current && i > 0) current.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
  }
  return out;
}

function serve(root) {
  const rules = parseHeaders(path.join(root, '_headers'));
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(root, p);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
    const headers = { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' };
    for (const r of rules) if (r.pattern === '/*') for (const [k, v] of r.headers) headers[k] = v;
    res.writeHead(200, headers);
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, url: 'http://127.0.0.1:' + server.address().port + '/' })));
}

module.exports = { serve, parseHeaders };
