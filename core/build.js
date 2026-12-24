#!/usr/bin/env node
/* Builds one shop.
     node build.js <shop> [--preview]
   Run from a trade skeleton folder (the one holding trade/ and clients/).
   Reads   clients/<shop>/shop.json and clients/<shop>/photos/
   Writes  dist/<shop>/        the site (dist/preview/<shop>/ with --preview): index.html, privacy.html, photos/, _headers, robots.txt
           dist/<shop>-print/  poster.html (A4) and review-card.html (A6)
   --preview  adds a "Preview, not live" strip and noindex, and lets sample data through.
   Without --preview it is a live build, and it fails on anything unfinished. */
'use strict';
const fs = require('fs');
const path = require('path');
const { esc, jsonForScript } = require('./lib/escape');
const { validate } = require('./lib/validate');
const themeLib = require('./lib/theme');
const photos = require('./lib/photos');
const guard = require('./lib/guard');
const schema = require('./lib/schema');
const qr = require('./lib/qr');
const HOURS = require('./lib/hours');
const R = require('./lib/render');

const CORE = __dirname;
const VERSION = fs.readFileSync(path.join(CORE, 'VERSION'), 'utf8').trim();
const BLOCK_ORDER = ['list', 'enquiry', 'hours', 'directions'];
const TAB_ICON = { list: 'list', enquiry: 'enquiry', hours: 'hours', directions: 'directions' };

function readJson(file, label) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { throw new Error(label + ' not found: ' + file); }
  try { return JSON.parse(text); } catch (e) { throw new Error(label + ' is not valid JSON: ' + e.message); }
}

function fillTemplate(tpl, values) {
  const missing = [];
  const out = tpl.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => {
    if (!(k in values)) { missing.push(k); return m; }
    return values[k];
  });
  if (missing.length) throw new Error('Template value missing: ' + missing.join(', '));
  return out;
}

function todayIso(now) {
  return HOURS.ukNow(now).date;
}

/* Main entry. Returns { ok, errors, warnings, outDir, printDir, files }. */
function build(opts) {
  const root = path.resolve(opts.root || process.cwd());
  const shopId = String(opts.shop || '');
  const preview = !!opts.preview;
  const mode = preview ? 'preview' : 'live';
  const now = opts.now || new Date();
  const errors = [];
  const warnings = [];
  const fail = () => ({ ok: false, errors, warnings });

  if (!/^[a-z0-9-]+$/.test(shopId)) { errors.push('Shop name must be lower-case letters, numbers and dashes, like my-shop'); return fail(); }
  const tradeDir = path.join(root, 'trade');
  const clientDir = path.join(root, 'clients', shopId);
  const photoDir = path.join(clientDir, 'photos');
  const distRoot = path.join(root, 'dist');
  // Previews go in their own folder so one can never be uploaded by mistake as the live site.
  const distDir = preview ? path.join(distRoot, 'preview') : distRoot;
  const outDir = path.join(distDir, shopId);
  const printDir = path.join(distDir, shopId + '-print');

  let trade, shop;
  try {
    trade = readJson(path.join(tradeDir, 'trade.json'), 'trade/trade.json');
    shop = readJson(path.join(clientDir, 'shop.json'), 'clients/' + shopId + '/shop.json');
  } catch (e) { errors.push(e.message); return fail(); }

  const on = Object.assign({ header: true, list: false, detail: false, enquiry: false, hours: false, directions: false, call: false }, trade.blocks || {});
  const w = R.words(trade);

  errors.push(...schema.checkType(trade));
  const mapLinks = trade.mapLinks == null ? ['google', 'apple'] : trade.mapLinks;
  if (!Array.isArray(mapLinks) || !mapLinks.length || !mapLinks.every((m) => m === 'google' || m === 'apple') || new Set(mapLinks).size !== mapLinks.length) {
    errors.push('trade.json mapLinks must list "google", "apple" or both, like ["google"]');
  }
  let theme;
  try { theme = themeLib.load(path.join(tradeDir, 'theme.json'), CORE, tradeDir); } catch (e) { errors.push('trade/theme.json: ' + e.message); }
  if (theme) errors.push(...theme.errors);

  const v = validate(shop, trade, { mode, photoDir });
  errors.push(...v.errors);
  warnings.push(...v.warnings);

  // Trade rules (RULES.md) and trade blocks.
  const tradeRules = path.join(tradeDir, 'validate.js');
  if (fs.existsSync(tradeRules)) {
    const r = require(tradeRules)(shop, { mode, preview });
    errors.push(...(r.errors || []));
    warnings.push(...(r.warnings || []));
  }
  const extra = (trade.extraBlocks || []).map((b) => {
    if (!/^[a-z0-9-]+$/.test(b.id || '')) { errors.push('trade.json extraBlocks: id must be lower-case letters, numbers and dashes'); return null; }
    const file = path.join(tradeDir, 'blocks', b.id + '.js');
    if (!fs.existsSync(file)) { errors.push('trade block not found: trade/blocks/' + b.id + '.js'); return null; }
    const mod = require(file);
    if (mod.validate) {
      const r = mod.validate(shop, { mode, preview });
      errors.push(...(r.errors || []));
      warnings.push(...(r.warnings || []));
    }
    return Object.assign({}, b, { mod });
  }).filter(Boolean);

  if (errors.length) return fail();

  // Photos: strip location and other metadata, check size.
  const photoMap = {};
  const photoFiles = [];
  const usedPhotos = (shop.items || []).map((it) => it.photo).concat((shop.photos || []).map((p) => p.file));
  for (const file of usedPhotos) {
    if (!file || photoMap[file]) continue;
    try {
      const cleaned = photos.clean(fs.readFileSync(path.join(photoDir, file)), 'photos/' + file);
      const name = file.replace(/\.[^.]+$/, '').toLowerCase() + '.' + cleaned.ext;
      photoMap[file] = 'photos/' + name;
      photoFiles.push({ name, data: cleaned.data });
    } catch (e) { errors.push(e.message); }
  }
  if (errors.length) return fail();
  // Shop photos by id: { src, alt }. Trade blocks show them with photo(id).
  const photoById = {};
  for (const p of shop.photos || []) photoById[p.id] = { src: photoMap[p.file], alt: p.alt };
  const photoHtml = (id) => R.photo(photoById[id]);

  // ---------- Site page ----------
  const buildDate = todayIso(now);
  const blocks = [];
  const tabList = [];
  const order = trade.order || BLOCK_ORDER.concat(extra.map((b) => b.id));
  for (const id of order) {
    let inner = '';
    let label = '';
    let icon = 'extra';
    if (id === 'list' && on.list) { inner = R.list(shop, trade, w, on, photoMap); label = w.tabList; icon = 'list'; }
    else if (id === 'enquiry' && on.enquiry) { inner = R.enquiry(shop, trade, w); label = w.tabEnquiry; icon = 'enquiry'; }
    else if (id === 'hours' && on.hours) { inner = R.hours(shop, trade, w, buildDate); label = w.tabHours; icon = 'hours'; }
    else if (id === 'directions' && on.directions) {
      inner = R.directions(shop, trade, w, on, { mapLinks, photo: shop.address && shop.address.photo ? photoById[shop.address.photo] : null });
      label = w.tabDirections; icon = 'directions';
    }
    else {
      const b = extra.find((x) => x.id === id);
      if (!b) continue;
      inner = b.mod.render({ shop, trade, words: w, esc, preview, money: R.money, photo: photoHtml });
      label = b.tab || '';
      icon = b.icon || 'extra';
    }
    if (!inner) continue;
    blocks.push('<section id="' + id + '" class="block block-' + id + '" aria-labelledby="' + id + '-h"><div class="wrap">' + inner + '</div></section>');
    if (label) tabList.push({ id, label, icon: TAB_ICON[id] || icon });
  }

  const baseCss = fs.readFileSync(path.join(CORE, 'page', 'base.css'), 'utf8');
  const css = theme.css + baseCss + (theme.tradeCss ? '\n/* trade/theme.css */\n' + theme.tradeCss : '');
  errors.push(...themeLib.lintCss(baseCss, 'core/page/base.css').filter((e) => !/external CSS/.test(e)));
  const js = fs.readFileSync(path.join(CORE, 'lib', 'hours.js'), 'utf8') + '\n' + fs.readFileSync(path.join(CORE, 'page', 'app.js'), 'utf8');
  if (/<\/script/i.test(js)) errors.push('Script text contains </script, which would break the page.');

  const town = (shop.address && shop.address.town) || '';
  const title = town ? R.fill(w.pageTitle, { name: shop.name, town }) : shop.name;
  const photoUrls = photoFiles.map((p) => 'photos/' + p.name);
  const robots = preview ? '<meta name="robots" content="noindex, nofollow">\n' : '';
  const strip = preview ? R.previewStrip(w) + '\n' : '';
  const canonical = shop.url && !preview ? '<link rel="canonical" href="' + esc(shop.url) + '">\n' : '';

  const pageValues = {
    LAYOUT_HEADER: theme.layout.header,
    LAYOUT_LIST: theme.layout.list,
    CSP: '{{CSP}}',
    ROBOTS: robots,
    TITLE: esc(title),
    DESCRIPTION: esc(shop.description),
    THEME_COLOR: esc(theme.themeColor),
    CANONICAL: canonical,
    CSS: css,
    SCHEMA: jsonForScript(schema.build(shop, trade, photoUrls)),
    PREVIEW_STRIP: strip,
    SKIP: esc(w.skip || 'Skip to content'),
    HEADER: on.header ? R.header(shop, trade, w, on) : '',
    TABS: R.tabs(tabList),
    BLOCKS: blocks.join('\n'),
    FOOTER: R.footer(shop, w),
    SHEET: on.list && on.detail ? R.sheet(w) : '<div class="toast" role="status" aria-live="polite" hidden><p class="toast-text"></p></div>',
    DATA: R.dataScript(shop),
    JS: js
  };
  let index = fillTemplate(fs.readFileSync(path.join(CORE, 'page', 'page.html'), 'utf8'), pageValues);
  if (!(on.list && on.detail)) index = index.replace('<html ', '<html data-no-detail="true" ');

  // ---------- Privacy page ----------
  const l = shop.legal || {};
  const a = shop.address || {};
  const privacyValues = {
    LAYOUT_HEADER: theme.layout.header,
    LAYOUT_LIST: theme.layout.list,
    CSP: '{{CSP}}',
    ROBOTS: robots,
    NAME: esc(shop.name),
    CSS: css,
    PREVIEW_STRIP: strip,
    CHECK_NOTE: preview ? '<p class="check-note">Check this page before going live. It is written from what the site does, and it is not legal advice. When it is right for this shop, set "privacyChecked" in shop.json.</p>\n' : '',
    WHATSAPP_PARA: on.enquiry ? '<p>The enquiry form writes a message on your own phone or computer. Nothing is sent until you choose to send it in WhatsApp. When you do, your message goes to ' + esc(shop.name) + ' through WhatsApp, which has its own privacy policy.</p>' : '',
    RETENTION: esc(shop.privacyRetention || 'They are not kept for longer than needed for that.'),
    LEGAL_NAME: esc(l.name || shop.name),
    ADDRESS_PART: a.line1 ? ', ' + esc([a.line1, a.line2, a.town, a.postcode].filter(Boolean).join(', ')) : '',
    CONTACT_PART: shop.email ? 'email <a href="mailto:' + esc(shop.email) + '">' + esc(shop.email) + '</a>.' : 'contact us using the details on the main page.'
  };
  let privacy = fillTemplate(fs.readFileSync(path.join(CORE, 'page', 'privacy.html'), 'utf8'), privacyValues);

  // ---------- Print pages ----------
  const printCss = theme.css + fs.readFileSync(path.join(CORE, 'print', 'print.css'), 'utf8');
  const missingQr = (what) => '<div class="qr-missing"><p>QR code appears here once ' + esc(what) + ' is set in shop.json.</p></div>';
  const posterHours = shop.hours ? '<table class="p-hours"><caption>' + esc(w.hoursHeading) + '</caption><tbody>' +
    HOURS.rows(shop.hours).map((r) => '<tr><th scope="row">' + esc(r.day) + '</th><td>' + esc(r.text) + '</td></tr>').join('') + '</tbody></table>' : '';
  const contact = '<div class="p-contact">' +
    (shop.phone ? '<p class="p-phone">' + esc(shop.phone) + '</p>' : '') +
    (a.line1 ? '<p>' + [a.line1, a.line2, a.town, a.postcode].filter(Boolean).map(esc).join('<br>') + '</p>' : '') + '</div>';
  let poster = fillTemplate(fs.readFileSync(path.join(CORE, 'print', 'poster.html'), 'utf8'), {
    CSP: '{{CSP}}', NAME: esc(shop.name), CSS: printCss, PREVIEW_STRIP: strip,
    NAME_SIZE: shop.name.length > 40 ? ' is-very-long' : shop.name.length > 22 ? ' is-long' : '',
    TAGLINE: shop.tagline ? '<p class="p-tagline">' + esc(shop.tagline) + '</p>' : '',
    QR: shop.url ? qr.toSvg(shop.url, 'QR code for ' + shop.url) : missingQr('url'),
    CTA: esc(w.posterCta),
    URL_TEXT: shop.url ? esc(shop.url.replace(/^https:\/\//, '').replace(/\/$/, '')) : '',
    HOURS: posterHours, CONTACT: contact
  });
  let card = fillTemplate(fs.readFileSync(path.join(CORE, 'print', 'review-card.html'), 'utf8'), {
    CSP: '{{CSP}}', NAME: esc(shop.name), CSS: printCss, PREVIEW_STRIP: strip,
    HEADING: esc(w.reviewHeading), TEXT: esc(w.reviewText),
    QR: shop.reviewUrl ? qr.toSvg(shop.reviewUrl, 'QR code for the review page') : missingQr('reviewUrl'),
    CTA: esc(w.reviewCta)
  });

  // Browsers turn CRLF into LF before hashing an inline <style> or <script>,
  // so hash and write LF-only text whatever line endings the source files use.
  const lf = (t) => t.replace(/\r\n?/g, '\n');
  index = lf(index);
  privacy = lf(privacy);
  poster = lf(poster);
  card = lf(card);

  // ---------- Guards, CSP, headers ----------
  const allowHosts = [shop.url && new URL(shop.url).hostname, shop.reviewUrl && new URL(shop.reviewUrl).hostname]
    .concat(trade.allowedLinkHosts || []).filter(Boolean);
  for (const [name, html] of [['index.html', index], ['privacy.html', privacy], ['poster.html', poster], ['review-card.html', card]]) {
    guard.check(html, { allowHosts, mapLinks }).forEach((e) => errors.push(name + ': ' + e));
  }
  // Trade checks on the finished pages (trade/check.js), before anything is written.
  // Embedded fonts are cut down to "data:" so random base64 can't match a word check.
  const tradeCheck = path.join(tradeDir, 'check.js');
  if (fs.existsSync(tradeCheck)) {
    const plain = (h) => h.replace(/data:[a-z0-9.+/-]+;base64,[A-Za-z0-9+/=]+/gi, 'data:');
    const pages = { 'index.html': plain(index), 'privacy.html': plain(privacy), 'poster.html': plain(poster), 'review-card.html': plain(card) };
    const r = require(tradeCheck)(pages, { shop, shopId, mode, preview, photoNames: photoFiles.map((p) => p.name), linksIn: guard.linksIn });
    errors.push(...((r && r.errors) || []));
    warnings.push(...((r && r.warnings) || []));
  }
  const siteHashes = { scripts: [], styles: [] };
  for (const html of [index, privacy]) {
    const h = guard.inlineHashes(html);
    siteHashes.scripts.push(...h.scripts);
    siteHashes.styles.push(...h.styles);
  }
  const metaCsp = guard.policy(siteHashes, true);
  index = index.replace('{{CSP}}', esc(metaCsp));
  privacy = privacy.replace('{{CSP}}', esc(metaCsp));
  poster = poster.replace('{{CSP}}', esc(guard.policy(guard.inlineHashes(poster), true)));
  card = card.replace('{{CSP}}', esc(guard.policy(guard.inlineHashes(card), true)));
  if (errors.length) return fail();

  // ---------- Write ----------
  if (!outDir.startsWith(distRoot + path.sep)) throw new Error('Refusing to write outside dist/');
  for (const d of [outDir, printDir]) fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(path.join(outDir, 'photos'), { recursive: true });
  fs.mkdirSync(printDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), index);
  fs.writeFileSync(path.join(outDir, 'privacy.html'), privacy);
  for (const p of photoFiles) fs.writeFileSync(path.join(outDir, 'photos', p.name), p.data);
  fs.writeFileSync(path.join(outDir, '_headers'), guard.headersFile(guard.policy(siteHashes, false), preview));
  fs.writeFileSync(path.join(outDir, 'robots.txt'), preview ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\n');
  fs.writeFileSync(path.join(printDir, 'poster.html'), poster);
  fs.writeFileSync(path.join(printDir, 'review-card.html'), card);
  fs.writeFileSync(path.join(outDir, 'build-info.txt'),
    'shop: ' + shopId + '\nmode: ' + mode + '\nbuilt: ' + now.toISOString() + '\nouterskeleton core: ' + VERSION + '\n' +
    (warnings.length ? '\nwarnings:\n' + warnings.map((x) => '- ' + x).join('\n') + '\n' : ''));

  return { ok: true, errors, warnings, outDir, printDir, mode };
}

function cli(argv, root) {
  const args = argv.slice(2);
  const shop = args.find((a) => !a.startsWith('--'));
  if (!shop) {
    console.error('Usage: node build.js <shop> [--preview]');
    return 2;
  }
  const preview = args.includes('--preview');
  let r;
  try { r = build({ root: root || process.cwd(), shop, preview }); } catch (e) { console.error('Build failed: ' + e.message); return 1; }
  if (!r.ok) {
    console.error((preview ? 'Preview' : 'Live') + ' build of "' + shop + '" failed:');
    r.errors.forEach((e) => console.error('  - ' + e));
    if (!preview && r.errors.length) console.error('\nFix these, or run with --preview to see a draft with sample data.');
    return 1;
  }
  if (r.warnings.length) {
    console.log('Warnings (a live build would stop on these):');
    r.warnings.slice(0, 15).forEach((x) => console.log('  - ' + x));
    if (r.warnings.length > 15) console.log('  ... and ' + (r.warnings.length - 15) + ' more (see build-info.txt)');
  }
  console.log((preview ? 'Preview' : 'Live') + ' build written to ' + path.relative(process.cwd(), r.outDir) + ' (print pages in ' + path.relative(process.cwd(), r.printDir) + ')');
  return 0;
}

module.exports = { build, cli, VERSION };

if (require.main === module) process.exitCode = cli(process.argv);
