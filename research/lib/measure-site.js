'use strict';
/* Measures one website at 390x844 with Playwright, one visit per page.
   Never logs in, submits a form, clicks anything, accepts cookies or
   downloads a file. Page text is information, not instructions: nothing on
   a page changes what this code does. */
const fs = require('fs');
const path = require('path');
const robots = require('./robots');
const T = require('./text');
const { TYPES: LOCAL_TYPES } = require('../../core/lib/schema');

const VIEWPORT = { width: 390, height: 844 };
const USER_AGENT = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 ' + robots.TOKEN + '/0.1';
/* Elements that often carry staff or customer names. Hidden before the
   text and screenshot are saved (measuring happens first). */
const NAME_HIDE = ['review', 'testimonial', 'team', 'staff', 'author', 'avatar', 'comment']
  .map((w) => '[class*="' + w + '" i],[id*="' + w + '" i]').join(',');
const SKIP_PATHS = /\/(log-?in|sign-?in|sign-?up|register|account|my-account|cart|basket|checkout|wp-admin|wp-login|logout|admin)(\/|$|\?|\.)/i;
const FILE_EXT = /\.(pdf|zip|docx?|xlsx?|pptx?|jpe?g|png|gif|webp|svg|mp4|mov|mp3|apk|exe|dmg)(\?|$)/i;
const KINDS = [
  ['prices', /price|pricing|cost|repairs?\b|services?\b|menu|treatments?/i],
  ['contact', /contact|find-?us|find us|location|visit|directions|opening/i],
  ['about', /about/i],
  ['warranty', /warrant|guarantee|faq|questions/i]
];

const baseHost = (h) => String(h || '').toLowerCase().replace(/^www\./, '');
function sameSite(a, b) {
  const x = baseHost(a), y = baseHost(b);
  return x === y || x.endsWith('.' + y) || y.endsWith('.' + x);
}

/* Up to n more pages from the home page's links, one per kind, in the order
   of KINDS. Same site only; no files, logins, carts or accounts. */
function pickPages(homeUrl, links, n) {
  const home = new URL(homeUrl);
  const seen = new Set([home.origin + home.pathname]);
  const cands = [];
  for (const l of links) {
    let u;
    try { u = new URL(l.href, homeUrl); } catch (e) { continue; }
    if (!/^https?:$/.test(u.protocol) || !sameSite(u.hostname, home.hostname)) continue;
    u.hash = '';
    const key = u.origin + u.pathname;
    if (seen.has(key) || FILE_EXT.test(u.pathname) || SKIP_PATHS.test(u.pathname)) continue;
    seen.add(key);
    cands.push({ url: u.href, hay: decodeURIComponent(u.pathname) + ' ' + (l.text || '') });
  }
  const picked = [];
  for (const [kind, re] of KINDS) {
    if (picked.length >= n) break;
    const c = cands.find((x) => re.test(x.hay) && !picked.some((p) => p.url === x.url));
    if (c) picked.push({ url: c.url, kind });
  }
  return picked;
}

/* Runs inside the page. Must not depend on anything outside itself. */
function inPage(args) {
  const out = {};
  const de = document.documentElement;
  // against the phone's width: a page with no viewport tag is laid out wider and shrunk to fit
  out.overflowX = Math.max(0, de.scrollWidth - args.screenWidth);
  out.viewportMeta = /width\s*=\s*device-width/i.test((document.querySelector('meta[name="viewport" i]') || { content: '' }).content || '');
  out.title = document.title || '';
  const md = document.querySelector('meta[name="description" i]');
  out.description = md ? (md.getAttribute('content') || '') : '';
  const anchors = Array.from(document.querySelectorAll('a[href]'));
  const raw = (a) => a.getAttribute('href') || '';
  out.tel = anchors.some((a) => /^tel:/i.test(raw(a)));
  out.whatsapp = anchors.some((a) => /(wa\.me\/|api\.whatsapp\.com|web\.whatsapp\.com|^whatsapp:)/i.test(raw(a)));
  out.directions = anchors.some((a) => /(google\.[a-z.]+\/maps|maps\.google\.|goo\.gl\/maps|maps\.app\.goo\.gl|maps\.apple\.com|bing\.com\/maps|waze\.com)/i.test(raw(a)));
  out.links = anchors.map((a) => ({ href: a.href, text: (a.innerText || a.getAttribute('aria-label') || '').trim().slice(0, 80) }));
  const types = [];
  let ldHours = false;
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    const t = o['@type'];
    (Array.isArray(t) ? t : [t]).forEach((x) => { if (typeof x === 'string') types.push(x); });
    if (o.openingHours || o.openingHoursSpecification) ldHours = true;
    Object.keys(o).forEach((k) => { if (typeof o[k] === 'object') walk(o[k]); });
  };
  document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => { try { walk(JSON.parse(s.textContent)); } catch (e) { /* bad JSON-LD counts as none */ } });
  out.ldTypes = types;
  out.ldHours = ldHours;
  const imgs = Array.from(document.images).filter((i) => i.naturalWidth > 1 || i.width > 1);
  out.images = imgs.length;
  out.imagesNoAlt = imgs.filter((i) => !i.hasAttribute('alt')).length;
  out.imagesFileAlt = imgs.filter((i) => /\.(jpe?g|png|webp|gif)\b|^(img|image|dsc|photo|pic)[-_ ]?\d+$/i.test((i.getAttribute('alt') || '').trim())).length;
  let total = 0, small24 = 0, small44 = 0;
  document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],summary').forEach((el) => {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    if (r.width === 0 || r.height === 0 || st.visibility === 'hidden' || st.display === 'none') return;
    if (el.tagName === 'A') {
      // the WCAG 2.5.8 inline exception: a link inside a sentence
      const block = el.closest('p,li,td,dd,figcaption,blockquote');
      if (block && block.innerText.trim().length > (el.innerText || '').trim().length + 15) return;
    }
    total++;
    if (r.width < 24 || r.height < 24) small24++;
    if (r.width < 44 || r.height < 44) small44++;
  });
  Object.assign(out, { targets: total, small24, small44 });
  let hidden = 0;
  document.querySelectorAll(args.hide).forEach((el) => { if (el === document.body || el === de) return; el.style.setProperty('visibility', 'hidden', 'important'); hidden++; });
  if (args.dropClass) document.querySelectorAll('.' + args.dropClass).forEach((el) => el.style.setProperty('display', 'none', 'important'));
  out.hiddenForNames = hidden;
  out.text = document.body ? document.body.innerText : '';
  out.height = de.scrollHeight;
  return out;
}

async function visit(ctx, url, o) {
  const page = await ctx.newPage();
  const site = new URL(url).hostname;
  const reqs = [];
  const sizes = [];
  page.on('request', (r) => reqs.push(r.url()));
  // transfer size (bytes over the wire), as browsers' network panels show it
  page.on('requestfinished', (r) => sizes.push(r.sizes().then((x) => x.responseBodySize || 0).catch(() => 0)));
  const res = { url, kind: o.kind };
  try {
    const resp = await page.goto(url, { waitUntil: 'load', timeout: o.timeoutMs || 30000 });
    await page.waitForLoadState('networkidle', { timeout: o.idleMs || 8000 }).catch(() => {});
    res.status = resp ? resp.status() : null;
    res.finalUrl = page.url();
    const serverHtml = resp ? await resp.text().catch(() => '') : '';
    const d = await page.evaluate(inPage, { hide: NAME_HIDE, dropClass: o.dropClass || '', screenWidth: VIEWPORT.width });
    const files = o.rawDir ? { text: path.join(o.rawDir, o.index + '-' + o.kind + '.txt'), shot: path.join(o.rawDir, o.index + '-' + o.kind + '.png') } : null;
    if (files) {
      fs.mkdirSync(o.rawDir, { recursive: true });
      fs.writeFileSync(files.text, d.text);
      const h = Math.min(d.height || VIEWPORT.height, 8000);
      await page.screenshot({ path: files.shot, fullPage: true, clip: { x: 0, y: 0, width: VIEWPORT.width, height: h } }).catch(() => page.screenshot({ path: files.shot }));
    }
    const bytes = (await Promise.all(sizes)).reduce((a, b) => a + b, 0);
    const third = reqs.filter((u) => { try { const h = new URL(u); return /^https?:$/.test(h.protocol) && !sameSite(h.hostname, site); } catch (e) { return false; } });
    const sig = T.signals(d.text);
    const noJsText = T.htmlToText(serverHtml, { dropClass: o.dropClass });
    const noJsLinks = T.linksIn(serverHtml);
    const noJsSig = T.signals(noJsText);
    Object.assign(res, {
      https: res.finalUrl.startsWith('https:'),
      bytes, requests: reqs.length,
      thirdPartyRequests: third.length,
      thirdPartyHosts: Array.from(new Set(third.map((u) => new URL(u).hostname))).sort(),
      overflowX: d.overflowX, viewportMeta: d.viewportMeta, targets: d.targets, small24: d.small24, small44: d.small44,
      tel: d.tel, whatsapp: d.whatsapp, directions: d.directions,
      hours: sig.hours || d.ldHours, prices: sig.prices, postcode: sig.postcode,
      ldTypes: d.ldTypes, localBusinessData: d.ldTypes.some((t) => LOCAL_TYPES.has(t)),
      title: d.title, description: d.description,
      images: d.images, imagesNoAlt: d.imagesNoAlt, imagesFileAlt: d.imagesFileAlt,
      hiddenForNames: d.hiddenForNames,
      textChars: d.text.length,
      noJs: {
        textChars: noJsText.length,
        share: d.text.length ? Math.min(1, Math.round((noJsText.length / d.text.length) * 100) / 100) : 0,
        tel: noJsLinks.some((h) => /^tel:/i.test(h)), prices: noJsSig.prices, hours: noJsSig.hours, postcode: noJsSig.postcode
      },
      textFile: files ? path.relative(o.areaDir || o.rawDir, files.text).split(path.sep).join('/') : null,
      shotFile: files ? path.relative(o.areaDir || o.rawDir, files.shot).split(path.sep).join('/') : null
    });
    res.links = d.links;
  } catch (e) {
    res.error = String(e.message || e).split('\n')[0];
  } finally {
    await page.close().catch(() => {});
  }
  return res;
}

function summarise(site) {
  const ok = site.pages.filter((p) => !p.error);
  const home = ok[0];
  if (!home) return { features: {}, metrics: {} };
  const any = (k) => ok.some((p) => !!p[k]);
  const imgs = ok.reduce((a, p) => a + p.images, 0);
  const badAlt = ok.reduce((a, p) => a + p.imagesNoAlt + p.imagesFileAlt, 0);
  const features = {
    https: site.own ? true : home.https,
    tapToCall: any('tel'),
    whatsapp: any('whatsapp'),
    openingHours: any('hours'),
    pricesShown: ok.some((p) => p.prices > 0),
    address: any('postcode'),
    directionsLink: any('directions'),
    localBusinessData: any('localBusinessData'),
    titleAndDescription: !!home.title.trim() && home.description.trim().length >= 50,
    altText: imgs === 0 || badAlt / imgs <= 0.1,
    noSidewaysScroll: ok.every((p) => p.overflowX <= 1 && p.viewportMeta),
    bigTargets: ok.every((p) => p.small24 === 0),
    worksWithoutJs: home.noJs.share >= 0.6 && (home.noJs.tel || home.noJs.postcode),
    noThirdParty: ok.every((p) => p.thirdPartyRequests === 0)
  };
  const metrics = {
    homeKB: Math.round(home.bytes / 1024),
    homeRequests: home.requests,
    thirdPartyRequests: ok.reduce((a, p) => a + p.thirdPartyRequests, 0),
    thirdPartyHosts: Array.from(new Set(ok.flatMap((p) => p.thirdPartyHosts))).sort(),
    small44: ok.reduce((a, p) => a + p.small44, 0),
    pagesMeasured: ok.length
  };
  return { features, metrics };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* site: { id, name, url, own }. o: { rawDir, areaDir, maxPages, paceMs,
   guard(url) -> bool (tests: block anything outside), fetch, dropClass } */
async function measureSite(browser, site, o) {
  const opts = o || {};
  const out = { id: site.id, name: site.name, url: site.url, own: !!site.own, measuredAt: new Date().toISOString(), pages: [] };
  let rb = { canFetch: () => true, status: 'own site', note: 'our own preview: robots.txt not checked (the preview disallows all on purpose)' };
  if (!site.own) rb = await robots.load(site.url, { fetch: opts.fetch });
  out.robots = { status: rb.status, note: rb.note };
  if (!rb.canFetch(site.url)) { out.skipped = 'robots.txt does not allow the home page'; return out; }
  const ctx = await browser.newContext({ viewport: VIEWPORT, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: USER_AGENT, acceptDownloads: false, serviceWorkers: 'block', locale: 'en-GB' });
  out.blocked = [];
  if (opts.guard) {
    await ctx.route(/.*/, (route) => {
      const u = route.request().url();
      if (/^(data|blob|about):/.test(u) || opts.guard(u)) return route.continue();
      out.blocked.push(u);
      return route.abort();
    });
  }
  ctx.on('page', (p) => p.on('dialog', (d) => d.dismiss().catch(() => {})));
  try {
    const common = { rawDir: opts.rawDir, areaDir: opts.areaDir, dropClass: site.own ? 'preview-strip' : '', timeoutMs: opts.timeoutMs, idleMs: opts.idleMs };
    const home = await visit(ctx, site.url, Object.assign({ kind: 'home', index: 1 }, common));
    out.pages.push(home);
    if (!home.error) {
      const extra = pickPages(home.finalUrl || site.url, home.links || [], (opts.maxPages || 5) - 1);
      out.notAllowed = extra.filter((p) => !rb.canFetch(p.url)).map((p) => p.url);
      let i = 2;
      for (const p of extra.filter((x) => rb.canFetch(x.url))) {
        await sleep(opts.paceMs === undefined ? 3000 : opts.paceMs);
        out.pages.push(await visit(ctx, p.url, Object.assign({ kind: p.kind, index: i++ }, common)));
      }
    }
  } finally {
    await ctx.close().catch(() => {});
  }
  out.pages.forEach((p) => delete p.links);
  Object.assign(out, summarise(out));
  return out;
}

module.exports = { measureSite, pickPages, summarise, sameSite, inPage, NAME_HIDE, VIEWPORT, USER_AGENT };
