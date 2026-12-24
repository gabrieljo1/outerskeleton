'use strict';
/* Serves the invented rival sites in tests/fixtures/rivals on 127.0.0.1 and
   logs every request, so tests can check what the research tools did and
   did not ask for. Nothing here leaves the machine. */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'fixtures', 'rivals');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.js': 'text/javascript', '.pdf': 'application/pdf', '.jpg': 'image/jpeg' };
const BIG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><!-- ' + 'x'.repeat(2 * 1024 * 1024) + ' --><rect width="300" height="200" fill="#888"/></svg>'); // a 2 MB picture for the weak site

/* opts: { dir, robotsStatus, host ('127.0.0.1' or 'localhost'), replace: { token: value } } */
function start(opts) {
  const log = [];
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    log.push(req.method + ' ' + p);
    if (p === '/robots.txt' && opts.robotsStatus) { res.writeHead(opts.robotsStatus); res.end('error'); return; }
    if (p === '/tracker.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end('window.__tracked = true;'); return; }
    if (p === '/big.svg' && opts.dir) { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); res.end(BIG); return; }
    const file = opts.dir ? path.join(ROOT, opts.dir, p.endsWith('/') ? p + 'index.html' : p) : null;
    if (!file || !file.startsWith(path.join(ROOT, opts.dir)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
    let body = fs.readFileSync(file);
    if (opts.replace && path.extname(file) === '.html') {
      let s = body.toString('utf8');
      for (const [k, v] of Object.entries(opts.replace)) s = s.split(k).join(v);
      body = Buffer.from(s);
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  });
  const host = opts.host || '127.0.0.1';
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, log, url: 'http://' + host + ':' + server.address().port + '/' })));
}

module.exports = { start, ROOT };
