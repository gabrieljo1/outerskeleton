#!/usr/bin/env node
/* Unit tests for core/lib and the build API. No browser needed.
   Run: node tests/unit.js */
'use strict';
const fs = require('fs');
const path = require('path');
const jsQR = require('jsqr');

const ROOT = path.join(__dirname, '..');
const CORE = path.join(ROOT, 'core');
const OUT = path.join(__dirname, 'out');
const { esc, jsonForScript, safeHref } = require('../core/lib/escape');
const contrast = require('../core/lib/contrast');
const HOURS = require('../core/lib/hours');
const V = require('../core/lib/validate');
const qr = require('../core/lib/qr');
const photos = require('../core/lib/photos');
const guard = require('../core/lib/guard');
const themeLib = require('../core/lib/theme');
const schema = require('../core/lib/schema');
const { build } = require('../core/build');

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: ok ? undefined : detail });
  console.log((ok ? '  PASS ' : '  FAIL ') + name + (ok || detail === undefined ? '' : '  -> ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))));
}
function section(title, fn) {
  console.log('\n' + title);
  try { fn(); } catch (e) { check(title + ' (no crash)', false, e.stack.split('\n').slice(0, 3).join(' | ')); }
}
const fixture = (p) => path.join(__dirname, 'fixtures', p);
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

/* ---------- Escaping ---------- */
section('Escaping', () => {
  check('esc encodes & < > " \'', esc('&<>"\'') === '&amp;&lt;&gt;&quot;&#x27;');
  check('esc turns null into empty text', esc(null) === '' && esc(undefined) === '');
  const j = jsonForScript({ a: '</script><b>&' + String.fromCharCode(0x2028) });
  check('JSON for script tags cannot close the tag', !/<\/script/i.test(j) && !j.includes(String.fromCharCode(0x2028)) && JSON.parse(j).a.startsWith('</script>'));
  check('safeHref blocks javascript: and data:', safeHref('javascript:alert(1)') === '#' && safeHref('data:text/html,x') === '#');
  check('safeHref keeps https, tel and mailto', safeHref('https://wa.me/1') === 'https://wa.me/1' && safeHref('tel:+441') === 'tel:+441' && safeHref('mailto:a@b.co') === 'mailto:a@b.co');
});

/* ---------- Contrast ---------- */
section('Contrast (WCAG 2.2)', () => {
  check('black on white is 21:1', Math.abs(contrast.ratio('#000000', '#ffffff') - 21) < 0.01);
  check('#777777 on white fails 4.5:1', contrast.ratio('#777777', '#ffffff') < 4.5);
  check('#767676 on white passes 4.5:1', contrast.ratio('#767676', '#ffffff') >= 4.5);
  const bad = contrast.checkTheme({ bg: '#ffffff', surface: '#ffffff', text: '#000000', muted: '#999999', brand: '#000000', onBrand: '#ffffff', accent: '#ffff00', onAccent: '#000000', link: '#0000ee', focus: '#000000', rule: '#000000' });
  check('a theme with pale muted text fails', bad.some((c) => c.fg === 'muted' && !c.ok));
});

/* ---------- Hours ---------- */
section('Opening hours', () => {
  const shop = readJson(fixture('trade-a/clients/sample-shop/shop.json'));
  const h = shop.hours, ex = shop.hoursExceptions;
  const at = (date, hhmm) => { const [a, b] = hhmm.split(':'); return { date, minutes: +a * 60 + +b }; };
  // 2026-12-11 is a Friday. Fri: 09:00-13:00 and 17:00-02:00.
  check('Friday 10:00 is open, closes 1pm', HOURS.status(h, ex, at('2026-12-11', '10:00')).text === 'Open now. Closes 1pm.');
  check('Friday 14:00 is closed, opens today at 5pm', HOURS.status(h, ex, at('2026-12-11', '14:00')).text === 'Closed now. Opens today at 5pm.');
  check('Friday 23:30 is open, closes 2am', HOURS.status(h, ex, at('2026-12-11', '23:30')).text === 'Open now. Closes 2am.');
  check('Saturday 01:30 is still open from Friday night', HOURS.status(h, ex, at('2026-12-12', '01:30')).open === true);
  check('Saturday 02:00 is closed', HOURS.status(h, ex, at('2026-12-12', '02:00')).open === false);
  check('Monday (closed all day) opens tomorrow at 9am', HOURS.status(h, ex, at('2026-12-14', '12:00')).text === 'Closed now. Opens tomorrow at 9am.');
  check('Christmas Day exception is closed', HOURS.status(h, ex, at('2026-12-25', '12:00')).text === 'Closed now. Opens tomorrow at 10am.');
  check("New Year's Eve uses the special hours", HOURS.status(h, ex, at('2026-12-31', '15:30')).open === false && HOURS.status(h, ex, at('2026-12-31', '14:00')).open === true);
  check('Sunday 18:00 opens Tuesday', HOURS.status(h, ex, at('2026-12-13', '18:00')).text === 'Closed now. Opens Tuesday at 9am.');
  check('UK time in summer is BST (UTC+1)', HOURS.ukNow(new Date('2026-07-01T12:00:00Z')).minutes === 13 * 60);
  check('UK time in winter is GMT', HOURS.ukNow(new Date('2026-12-01T12:00:00Z')).minutes === 12 * 60);
  check('hours validation catches a bad time', HOURS.validate(Object.assign({}, h, { mon: [['9am', '5pm']] })).length > 0);
  check('hours validation catches a missing day', HOURS.validate({ mon: [] }).length >= 6);
  check('rows say Closed for an empty day', HOURS.rows(h)[0].text === 'Closed');
  check('labels: noon and midnight', HOURS.label('12:00') === 'noon' && HOURS.label('00:00') === 'midnight' && HOURS.label('17:30') === '5:30pm');
});

/* ---------- Validation ---------- */
section('shop.json validation', () => {
  const trade = readJson(fixture('trade-a/trade/trade.json'));
  const sample = readJson(fixture('trade-a/clients/sample-shop/shop.json'));
  const prev = V.validate(sample, trade, { mode: 'preview' });
  check('sample shop passes a preview build check', prev.errors.length === 0, prev.errors);
  const live = V.validate(sample, trade, { mode: 'live' });
  check('sample shop fails a live build check', live.errors.length > 0);
  check('live check names the sample tag', live.errors.some((e) => /tagged "sample"/.test(e)));
  check('live check names drama phone numbers', live.errors.some((e) => /phone is an Ofcom drama number/.test(e)) && live.errors.some((e) => /whatsapp is an Ofcom drama number/.test(e)));
  check('live check names example domains', live.errors.some((e) => /^url looks like a placeholder/.test(e)));
  check('live check names the dummy postcode', live.errors.some((e) => /ZZ99/.test(e)));
  check('Ofcom ranges: 020 7946 0000 is drama', V.isDramaNumber('020 7946 0000'));
  check('Ofcom ranges: +44 7700 900999 is drama', V.isDramaNumber('+44 7700 900999'));
  check('Ofcom ranges: 07700 901000 is not drama', !V.isDramaNumber('07700 901000'));
  check('wa.me digits drop the 0 and add 44', V.waDigits('07700 900123') === '447700900123');
  const withCost = JSON.parse(JSON.stringify(sample));
  withCost.items[0].cost = 3;
  check('a "cost" field is refused even in preview', V.validate(withCost, trade, { mode: 'preview' }).errors.some((e) => /cost/.test(e)));
  const withKey = JSON.parse(JSON.stringify(sample));
  withKey.tagline = 'key sk_live_' + 'abcdefghijklmnop';
  check('a value that looks like a secret key is refused', V.validate(withKey, trade, { mode: 'preview' }).errors.some((e) => /secret key/.test(e)));
  const ltd = JSON.parse(JSON.stringify(sample));
  ltd.legal = { name: 'Sample Ltd', companyNumber: '1234' };
  const lerr = V.validate(ltd, trade, { mode: 'preview' }).errors;
  check('company number, office and register are checked', lerr.some((e) => /companyNumber/.test(e)) && lerr.some((e) => /registeredOffice/.test(e)) && lerr.some((e) => /registeredIn/.test(e)));
  const badPhoto = JSON.parse(JSON.stringify(sample));
  badPhoto.items[0].alt = 'IMG_2041.jpg';
  check('alt text that is a file name is refused', V.validate(badPhoto, trade, { mode: 'preview' }).errors.some((e) => /alt/.test(e)));
  const badReview = JSON.parse(JSON.stringify(sample));
  badReview.reviewUrl = 'https://reviews.example-other.com/x';
  check('review links only on Google hosts', V.validate(badReview, trade, { mode: 'preview' }).errors.some((e) => /reviewUrl/.test(e)));
  const noName = JSON.parse(JSON.stringify(sample));
  delete noName.name;
  check('missing name stops even a preview', V.validate(noName, trade, { mode: 'preview' }).errors.some((e) => /^name is required/.test(e)));
});

/* ---------- QR ---------- */
function decodeMatrix(m) {
  const q = 4, s = 4, n = (m.length + 2 * q) * s;
  const px = new Uint8ClampedArray(n * n * 4).fill(255);
  m.forEach((row, y) => row.forEach((d, x) => {
    if (!d) return;
    for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) { const i = (((y + q) * s + dy) * n + ((x + q) * s + dx)) * 4; px[i] = px[i + 1] = px[i + 2] = 0; }
  }));
  const r = jsQR(px, n, n);
  return r && r.data;
}
section('QR codes (decoded with jsQR)', () => {
  const samples = ['https://a.co', 'https://sample-shop-a.example/', 'https://g.page/r/sample-review-link/review',
    'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent('1 Sample Street, Testford ZZ99 9ZZ'),
    'x'.repeat(120), 'y'.repeat(180), 'z'.repeat(213), 'Café £5 ✓'];
  for (const t of samples) check('QR round trip, ' + t.length + ' chars: ' + t.slice(0, 40), decodeMatrix(qr.encode(t)) === t);
  let threw = false;
  try { qr.encode('w'.repeat(300)); } catch (e) { threw = true; }
  check('QR refuses text that is too long', threw);
  const svg = qr.toSvg('https://a.co', 'QR <test>');
  check('QR SVG escapes its label and has a white quiet zone', svg.includes('QR &lt;test&gt;') && svg.includes('fill="#ffffff"'));
});

/* ---------- Photos ---------- */
section('Photo metadata', () => {
  const dir = fixture('trade-a/clients/sample-shop/photos');
  for (const f of ['sample-one.jpg', 'sample-two.png', 'sample-three.webp']) {
    const raw = fs.readFileSync(path.join(dir, f));
    check(f + ' has planted location data before cleaning', photos.hasMetadata(raw));
    const out = photos.clean(raw, f);
    check(f + ' has no metadata after cleaning', !photos.hasMetadata(out.data));
    check(f + ' still has its image data', out.data.length > raw.length * 0.5);
  }
  const png = photos.clean(fs.readFileSync(path.join(dir, 'sample-two.png')), 'p').data;
  check('cleaned PNG still ends with IEND', png.toString('latin1', png.length - 8, png.length - 4) === 'IEND');
  const webp = photos.clean(fs.readFileSync(path.join(dir, 'sample-three.webp')), 'w').data;
  check('cleaned WebP has a correct RIFF size', webp.readUInt32LE(4) === webp.length - 8);
  // A JPEG with an EXIF rotation flag of 6 (stored sideways).
  const jpg = fs.readFileSync(path.join(dir, 'sample-one.jpg'));
  const tiff = Buffer.alloc(26);
  tiff.write('MM', 0, 'latin1'); tiff.writeUInt16BE(42, 2); tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8); tiff.writeUInt16BE(0x0112, 10); tiff.writeUInt16BE(3, 12); tiff.writeUInt32BE(1, 14); tiff.writeUInt16BE(6, 18);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.alloc(4); head.writeUInt16BE(0xffe1, 0); head.writeUInt16BE(body.length + 2, 2);
  const rotated = Buffer.concat([jpg.subarray(0, 2), head, body, jpg.subarray(2)]);
  let msg = '';
  try { photos.clean(rotated, 'rotated.jpg'); } catch (e) { msg = e.message; }
  check('a photo stored sideways is refused with a plain message', /sideways/.test(msg));
  let big = '';
  try { photos.clean(Buffer.concat([jpg.subarray(0, jpg.length - 2), Buffer.alloc(500 * 1024), jpg.subarray(jpg.length - 2)]), 'big.jpg'); } catch (e) { big = e.message; }
  check('a photo over 400 KB is refused', /too big/.test(big));
  let gif = '';
  try { photos.clean(Buffer.from('GIF89a......'), 'x.gif'); } catch (e) { gif = e.message; }
  check('a GIF is refused', /JPEG, PNG or WebP/.test(gif));
});

/* ---------- Guard ---------- */
section('Output guard (links, requests, secrets)', () => {
  const allow = ['sample-shop-a.example'];
  check('wa.me, tel, mailto and in-page links are allowed', ['https://wa.me/447700900123?text=hi', 'tel:+441614960123', 'mailto:a@b.co', '#prices', 'privacy.html'].every((u) => guard.approvedLink(u, allow)));
  check('Google and Apple Maps directions are allowed', guard.approvedLink('https://www.google.com/maps/dir/?api=1&destination=x', allow) && guard.approvedLink('https://maps.apple.com/?daddr=x', allow));
  check('google.com outside /maps/ is not allowed', !guard.approvedLink('https://www.google.com/search?q=x', allow));
  check('http:// and unknown hosts are not allowed', !guard.approvedLink('http://wa.me/1', allow) && !guard.approvedLink('https://tracker.example.net/', allow));
  check('javascript: links are not allowed', !guard.approvedLink('javascript:alert(1)', allow));
  const bad = guard.check('<img src="https://cdn.example.net/x.png"><iframe src="x"></iframe><a href="https://evil.example.net">x</a><script src="a.js"></script><link rel="stylesheet" href="x.css"><p style="color:red">x</p><b onclick="x()">x</b>', { allowHosts: allow });
  check('guard flags outside image, iframe, link, script, stylesheet, style and onclick', bad.length >= 7, bad);
  check('guard ignores escaped text that looks like markup', guard.check('<p>&lt;img src=x onerror=alert(1)&gt; " onmouseover="x</p>', { allowHosts: [] }).length === 0);
  check('guard finds a secret key in the page', guard.check('<p>AKIA' + 'ABCDEFGHIJKLMNOP</p>', { allowHosts: [] }).some((e) => /secret/.test(e)));
  const html = '<style>a{}</style><script>x()</script><script type="application/ld+json">{}</script>';
  const h = guard.inlineHashes(html);
  check('CSP hashes cover scripts and styles but not JSON data', h.scripts.length === 1 && h.styles.length === 1);
  const p = guard.policy(h, false);
  check('CSP has no unsafe-inline and blocks framing', !/unsafe-inline/.test(p) && /frame-ancestors 'none'/.test(p) && /default-src 'none'/.test(p));
  check('meta CSP leaves out frame-ancestors (ignored in meta)', !/frame-ancestors/.test(guard.policy(h, true)));
  const hdr = guard.headersFile(p, true);
  check('_headers lines are under 2,000 characters (Cloudflare limit)', hdr.split('\n').every((l) => l.length < 2000));
  check('preview _headers adds noindex', /X-Robots-Tag: noindex/.test(hdr) && !/X-Robots-Tag/.test(guard.headersFile(p, false)));
});

/* ---------- Theme ---------- */
section('Theme rules', () => {
  check('gradients are refused', themeLib.lintCss('.a{background:linear-gradient(#800080,#fff)}', 'x').length === 1);
  check('glass (backdrop-filter) is refused', themeLib.lintCss('.a{backdrop-filter:blur(8px)}', 'x').length === 1);
  check('the Inter font is refused', themeLib.lintCss('body{font-family:Inter,sans-serif}', 'x').length === 1);
  check('outside font or image files are refused', themeLib.lintCss('.a{background:url(https://x.example/a.png)}', 'x').length === 1);
  check('data: URLs are fine', themeLib.lintCss('.a{background:url("data:image/png;base64,AA")}', 'x').length === 0);
  const tmp = path.join(OUT, 'theme-test');
  fs.mkdirSync(tmp, { recursive: true });
  const t = readJson(fixture('trade-a/trade/theme.json'));
  t.colors.muted = '#B0B0B0';
  fs.writeFileSync(path.join(tmp, 'theme.json'), JSON.stringify(t));
  const r = themeLib.load(path.join(tmp, 'theme.json'), CORE, tmp);
  check('a low-contrast theme fails the build', r.errors.some((e) => /contrast muted on bg/.test(e)), r.errors);
  t.colors.muted = '#57534A';
  t.fonts = [{ family: 'Inter', file: 'core:archivo-latin-var.woff2' }];
  fs.writeFileSync(path.join(tmp, 'theme.json'), JSON.stringify(t));
  check('a theme naming Inter fails', themeLib.load(path.join(tmp, 'theme.json'), CORE, tmp).errors.some((e) => /Inter/.test(e)));
  t.fonts = [{ family: 'Other', file: 'fonts/other.woff2' }];
  fs.mkdirSync(path.join(tmp, 'fonts'), { recursive: true });
  fs.copyFileSync(path.join(CORE, 'fonts', 'archivo-latin-var.woff2'), path.join(tmp, 'fonts', 'other.woff2'));
  fs.rmSync(path.join(tmp, 'fonts', 'OFL.txt'), { force: true });
  fs.writeFileSync(path.join(tmp, 'theme.json'), JSON.stringify(t));
  check('a font without a licence file fails', themeLib.load(path.join(tmp, 'theme.json'), CORE, tmp).errors.some((e) => /licence/.test(e)));
});

/* ---------- Schema ---------- */
section('Structured data', () => {
  check('known LocalBusiness subtypes pass', schema.checkType({ schemaType: 'FastFoodRestaurant' }).length === 0 && schema.checkType({ schemaType: 'MobilePhoneStore' }).length === 0);
  check('an unchecked type needs schemaTypeSource', schema.checkType({ schemaType: 'HairSalon' }).length === 1 && schema.checkType({ schemaType: 'HairSalon', schemaTypeSource: 'https://schema.org/HairSalon' }).length === 0);
  const shop = readJson(fixture('trade-a/clients/sample-shop/shop.json'));
  const d = schema.build(shop, { schemaType: 'LocalBusiness' }, ['photos/a.jpg']);
  check('telephone is in +44 form', d.telephone === '+441614960123');
  check('no ratings or reviews are ever added', !('aggregateRating' in d) && !('review' in d));
  check('opening hours and special hours are included', d.openingHoursSpecification.length === 7 && d.specialOpeningHoursSpecification.length === 2);
  check('image URLs are absolute', d.image[0] === 'https://sample-shop-a.example/photos/a.jpg');
});

/* ---------- Core has no trade wording ---------- */
section('Core is generic', () => {
  const files = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (/\.(js|html|css|json)$/.test(e.name)) files.push(p);
  });
  walk(CORE);
  const banned = /\b(ticket|resale|kebab|pizza|barber|haircut|phone repair|takeaway|menu)\b/i;
  const hits = files.filter((f) => banned.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(ROOT, f) + ': ' + banned.exec(fs.readFileSync(f, 'utf8'))[0]);
  check('no trade words in core/', hits.length === 0, hits);
});

/* ---------- Build API ---------- */
section('Build', () => {
  const r1 = build({ root: fixture('trade-a'), shop: 'sample-shop', preview: true, now: new Date('2026-12-08T12:00:00Z') });
  check('preview build of the sample shop succeeds', r1.ok, r1.errors);
  const r2 = build({ root: fixture('trade-a'), shop: 'sample-shop', preview: false });
  check('live build of the sample shop fails', !r2.ok && r2.errors.length > 5);
  check('a failed live build writes nothing to dist/<shop>', !fs.existsSync(path.join(fixture('trade-a'), 'dist', 'sample-shop')));
  check('shop names cannot reach outside clients/', !build({ root: fixture('trade-a'), shop: '../trade', preview: true }).ok);
  const html = fs.readFileSync(path.join(r1.outDir, 'index.html'), 'utf8');
  check('preview page has the strip and noindex', html.includes('Preview, not live.') && /<meta name="robots" content="noindex, nofollow">/.test(html));
  check('preview goes to dist/preview/<shop>', r1.outDir.endsWith(path.join('dist', 'preview', 'sample-shop')));
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
  check('LocalBusiness data parses and uses the trade type', ld['@type'] === 'LocalBusiness' && ld.name === 'Sample Shop A');
  check('page title and description are set', /<title>Sample Shop A, Testford<\/title>/.test(html) && /<meta name="description" content="Sample Shop A is invented/.test(html));
  const headers = fs.readFileSync(path.join(r1.outDir, '_headers'), 'utf8');
  const csp = /Content-Security-Policy: (.*)/.exec(headers)[1];
  const hashes = guard.inlineHashes(html);
  check('_headers CSP holds the hash of every inline script and style', hashes.scripts.concat(hashes.styles).every((h) => csp.includes(h)));
  check('no http:// anywhere in the page', !/http:\/\/(?!www\.w3\.org\/2000\/svg)/.test(html));
  for (const f of fs.readdirSync(path.join(r1.outDir, 'photos'))) check('built photo ' + f + ' has no metadata', !photos.hasMetadata(fs.readFileSync(path.join(r1.outDir, 'photos', f))));
  const info = fs.readFileSync(path.join(r1.outDir, 'build-info.txt'), 'utf8');
  check('build-info records the core version', info.includes('outerskeleton core: ' + fs.readFileSync(path.join(CORE, 'VERSION'), 'utf8').trim()));

  // A complete, invented shop that a live build accepts (kept in tests/out, never published).
  const liveRoot = path.join(OUT, 'live-root');
  fs.rmSync(liveRoot, { recursive: true, force: true });
  fs.cpSync(fixture('trade-a/trade'), path.join(liveRoot, 'trade'), { recursive: true });
  fs.writeFileSync(path.join(liveRoot, 'build.js'), "#!/usr/bin/env node\n'use strict';\nprocess.exitCode = require('" + path.join(CORE, 'build.js').replace(/\\/g, '/') + "').cli(process.argv, __dirname);\n");
  const shopDir = path.join(liveRoot, 'clients', 'live-test');
  fs.mkdirSync(path.join(shopDir, 'photos'), { recursive: true });
  fs.copyFileSync(path.join(fixture('trade-a/clients/sample-shop/photos'), 'sample-one.jpg'), path.join(shopDir, 'photos', 'photo-one.jpg'));
  const s = readJson(fixture('trade-a/clients/sample-shop/shop.json'));
  Object.assign(s, {
    name: 'Live Test Shop', tagline: 'Invented, for the live build test only.',
    description: 'Live Test Shop is invented data used only to check that a complete shop passes the live build.',
    url: 'https://www.outerskeleton-live-test.co.uk/', phone: '020 0000 0000', whatsapp: '07000 000001',
    email: 'hello@outerskeleton-live-test.co.uk', address: { line1: '2 Test Lane', town: 'Testford', postcode: 'TE1 1ST' },
    legal: { name: 'Live Test Shop' }, reviewUrl: 'https://g.page/r/outerskeleton-live-test/review', privacyChecked: '2026-12-08'
  });
  delete s.sample;
  delete s.photos;
  delete s.unconfirmed;
  s.items = s.items.map((it, i) => Object.assign({}, it, { sample: undefined, photo: i === 0 ? 'photo-one.jpg' : undefined, alt: i === 0 ? 'Blue and yellow blocks on a grey table' : undefined }));
  s.items.forEach((it) => { delete it.sample; if (!it.photo) { delete it.photo; delete it.alt; } });
  fs.writeFileSync(path.join(shopDir, 'shop.json'), JSON.stringify(s, null, 2));
  const r3 = build({ root: liveRoot, shop: 'live-test', preview: false });
  check('live build of a complete shop succeeds', r3.ok, r3.errors);
  if (r3.ok) {
    const live = fs.readFileSync(path.join(r3.outDir, 'index.html'), 'utf8');
    check('live page has no strip and no noindex', !live.includes('Preview, not live') && !/noindex/.test(live));
    check('live page has a canonical link', live.includes('<link rel="canonical" href="https://www.outerskeleton-live-test.co.uk/">'));
    check('live robots.txt allows crawling', /Allow: \//.test(fs.readFileSync(path.join(r3.outDir, 'robots.txt'), 'utf8')));
    check('live _headers has no noindex', !/X-Robots-Tag/.test(fs.readFileSync(path.join(r3.outDir, '_headers'), 'utf8')));
    const priv = fs.readFileSync(path.join(r3.outDir, 'privacy.html'), 'utf8');
    check('live privacy page drops the "check before going live" note', !/Check this page before going live/.test(priv));
  }
  const cost = JSON.parse(JSON.stringify(s));
  cost.items[0].costPrice = 2;
  fs.writeFileSync(path.join(shopDir, 'shop.json'), JSON.stringify(cost));
  const r4 = build({ root: liveRoot, shop: 'live-test', preview: false });
  check('a shop.json with a costPrice field does not build', !r4.ok && r4.errors.some((e) => /costPrice/.test(e)));

  const rb = build({ root: fixture('trade-b'), shop: 'sample-shop', preview: true });
  check('trade B (cards, dark theme, extra block, trade rule) builds', rb.ok, rb.errors);
  const bshop = readJson(fixture('trade-b/clients/sample-shop/shop.json'));
  const bNoNotice = JSON.parse(JSON.stringify(bshop));
  delete bNoNotice.extra;
  const bRoot = path.join(OUT, 'trade-b-rule');
  fs.rmSync(bRoot, { recursive: true, force: true });
  fs.cpSync(fixture('trade-b/trade'), path.join(bRoot, 'trade'), { recursive: true });
  fs.cpSync(fixture('trade-b/clients/sample-shop/photos'), path.join(bRoot, 'clients', 'x', 'photos'), { recursive: true });
  fs.writeFileSync(path.join(bRoot, 'clients', 'x', 'shop.json'), JSON.stringify(bNoNotice));
  const rb2 = build({ root: bRoot, shop: 'x', preview: true });
  check("a trade block's own check can stop the build", !rb2.ok && rb2.errors.some((e) => /extra\.notice/.test(e)));
  const bNoDetails = JSON.parse(JSON.stringify(bshop));
  delete bNoDetails.items[0].details;
  fs.writeFileSync(path.join(bRoot, 'clients', 'x', 'shop.json'), JSON.stringify(bNoDetails));
  check("a trade rule in trade/validate.js can stop the build", build({ root: bRoot, shop: 'x', preview: true }).errors.some((e) => /trade B rule/.test(e)));
  const bHtml = fs.readFileSync(path.join(rb.outDir, 'index.html'), 'utf8');
  check('trade B uses its own layout and type', /data-header="stack" data-list="cards"/.test(bHtml) && /--display-stretch:72%/.test(bHtml));
  const aHtml = fs.readFileSync(path.join(fixture('trade-a'), 'dist', 'preview', 'sample-shop', 'index.html'), 'utf8');
  check('trade A uses a different layout and type', /data-header="band" data-list="rows"/.test(aHtml) && /--display-stretch:125%/.test(aHtml));
});

/* ---------- 0.2.0: unconfirmed facts, shop photos, map links, trade page checks ---------- */
section('Facts the owner has not confirmed (unconfirmed)', () => {
  const trade = readJson(fixture('trade-a/trade/trade.json'));
  const base = { name: 'Real Shop', description: 'A shop.', unconfirmed: ['opening hours'] };
  const prev = V.validate(base, trade, { mode: 'preview' });
  check('preview: each unconfirmed fact is a warning', prev.warnings.some((w) => /not confirmed by the owner yet: opening hours/.test(w)) && !prev.errors.some((e) => /confirmed/.test(e)));
  check('live: each unconfirmed fact stops the build', V.validate(base, trade, { mode: 'live' }).errors.some((e) => /not confirmed by the owner yet: opening hours/.test(e)));
  check('an empty list passes', !V.validate(Object.assign({}, base, { unconfirmed: [] }), trade, { mode: 'live' }).errors.some((e) => /confirm/.test(e)));
  check('a list of non-text is refused', V.validate(Object.assign({}, base, { unconfirmed: 'hours' }), trade, { mode: 'preview' }).errors.some((e) => /^unconfirmed must be a list/.test(e)));
});

section('Shop photos not tied to an item (photos, address.photo)', () => {
  const trade = readJson(fixture('trade-a/trade/trade.json'));
  const photoDir = fixture('trade-a/clients/sample-shop/photos');
  const base = () => ({ name: 'Real Shop', description: 'A shop.', address: { line1: '1 A Street', town: 'Town', postcode: 'M1 1AA', photo: 'front' }, photos: [{ id: 'front', file: 'sample-two.png', alt: 'The shop front from across the road' }] });
  const errs = (s) => V.validate(s, trade, { mode: 'preview', photoDir }).errors.filter((e) => /photo/.test(e));
  check('a valid shop photo passes', errs(base()).length === 0, errs(base()));
  let s = base(); s.photos.push(Object.assign({}, s.photos[0]));
  check('an id used twice is refused', errs(s).some((e) => /used twice/.test(e)));
  s = base(); s.photos[0].alt = 'front.jpg';
  check('alt text that is a file name is refused', errs(s).some((e) => /photos\[0\]\.alt/.test(e)));
  s = base(); s.photos[0].file = 'missing.jpg';
  check('a missing file is refused', errs(s).some((e) => /photos\/missing\.jpg not found/.test(e)));
  s = base(); s.address.photo = 'inside';
  check('address.photo must name one of the photos', errs(s).some((e) => /address\.photo/.test(e)));
  const r = build({ root: fixture('trade-a'), shop: 'sample-shop', preview: true });
  const html = r.ok ? fs.readFileSync(path.join(r.outDir, 'index.html'), 'utf8') : '';
  const dir = /<section id="directions"[\s\S]*?<\/section>/.exec(html);
  check('address.photo shows in the directions block', dir && /<figure class="shop-photo"><img src="photos\/sample-two\.png" alt="Invented picture: coloured blocks/.test(dir[0]), r.errors);
  const rb = build({ root: fixture('trade-b'), shop: 'sample-shop', preview: true });
  const bhtml = rb.ok ? fs.readFileSync(path.join(rb.outDir, 'index.html'), 'utf8') : '';
  const notice = /<section id="notice"[\s\S]*?<\/section>/.exec(bhtml);
  check('a trade block shows a shop photo with photo(id)', notice && /<img src="photos\/sample-one\.jpg" alt="Invented picture: coloured blocks on a grey table\."/.test(notice[0]), rb.errors);
  check('shop photos are copied with metadata stripped', rb.ok && !photos.hasMetadata(fs.readFileSync(path.join(rb.outDir, 'photos', 'sample-one.jpg'))));
});

section('Map links (trade.json mapLinks)', () => {
  check('guard: Apple Maps is refused when the trade lists only Google', !guard.approvedLink('https://maps.apple.com/?daddr=x', [], ['google']) && guard.approvedLink('https://www.google.com/maps/dir/?api=1', [], ['google']));
  check('guard: Google Maps is refused when the trade lists only Apple', !guard.approvedLink('https://www.google.com/maps/dir/?api=1', [], ['apple']));
  const a = fs.readFileSync(path.join(fixture('trade-a'), 'dist', 'preview', 'sample-shop', 'index.html'), 'utf8');
  const b = fs.readFileSync(path.join(fixture('trade-b'), 'dist', 'preview', 'sample-shop', 'index.html'), 'utf8');
  check('default: both Google and Apple Maps buttons', /href="https:\/\/www\.google\.com\/maps\//.test(a) && /href="https:\/\/maps\.apple\.com\//.test(a));
  check('["google"]: no Apple Maps button, Google is the main button', !/maps\.apple\.com/.test(b) && /class="btn btn-brand" href="https:\/\/www\.google\.com\/maps\//.test(b));
  const root = path.join(OUT, 'maplinks');
  fs.rmSync(root, { recursive: true, force: true });
  fs.cpSync(fixture('trade-a'), root, { recursive: true, filter: (p) => !p.includes(path.sep + 'dist') });
  const tj = path.join(root, 'trade', 'trade.json');
  fs.writeFileSync(tj, JSON.stringify(Object.assign(readJson(tj), { mapLinks: ['bing'] })));
  check('an unknown map site stops the build', build({ root, shop: 'sample-shop', preview: true }).errors.some((e) => /mapLinks/.test(e)));
});

section('Trade checks on the finished pages (trade/check.js)', () => {
  check('linksIn lists hrefs and form actions, decodes &amp; and skips <link>', JSON.stringify(guard.linksIn('<link rel="canonical" href="https://a.co/"><a href="https://wa.me/1?a=1&amp;b=2">x</a><form action="https://wa.me/1"></form>')) === JSON.stringify(['https://wa.me/1?a=1&b=2', 'https://wa.me/1']));
  const root = path.join(OUT, 'trade-check');
  fs.rmSync(root, { recursive: true, force: true });
  fs.cpSync(fixture('trade-b'), root, { recursive: true, filter: (p) => !p.includes(path.sep + 'dist') });
  const sj = path.join(root, 'clients', 'sample-shop', 'shop.json');
  const shop = readJson(sj);
  const ok = build({ root, shop: 'sample-shop', preview: true });
  check('trade B check passes its own sample shop', ok.ok, ok.errors);
  fs.writeFileSync(sj, JSON.stringify(Object.assign({}, shop, { tagline: 'A forbidden word' })));
  fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
  const bad = build({ root, shop: 'sample-shop', preview: true });
  check('a word the trade refuses stops the build', !bad.ok && bad.errors.some((e) => /index\.html: uses a word trade B does not allow/.test(e)), bad.errors);
  check('...before anything is written', !fs.existsSync(path.join(root, 'dist', 'preview', 'sample-shop')));
  fs.writeFileSync(sj, JSON.stringify(shop));
  fs.writeFileSync(path.join(root, 'trade', 'check.js'), "module.exports = (pages, ctx) => ({ errors: Object.values(pages).some((h) => /base64,[A-Za-z0-9+/]{40}/.test(h)) ? ['embedded data reached the check'] : [], warnings: ['ctx ' + ctx.mode + ' ' + ctx.shopId + ' ' + ctx.photoNames.length] });");
  delete require.cache[path.join(root, 'trade', 'check.js')];
  const r = build({ root, shop: 'sample-shop', preview: true });
  check('embedded fonts are cut out before the check sees the pages', r.ok, r.errors);
  check('the check gets mode, shop id and photo names, and its warnings are kept', r.warnings.includes('ctx preview sample-shop 3'), r.warnings);
});

section('Windows line endings (CRLF) in source files', () => {
  // Browsers turn CRLF into LF before hashing an inline <style> or <script>,
  // so a CRLF theme.css would no longer match its CSP hash and be blocked.
  const root = path.join(OUT, 'crlf');
  fs.rmSync(root, { recursive: true, force: true });
  fs.cpSync(fixture('trade-b'), root, { recursive: true, filter: (p) => !p.includes(path.sep + 'dist') });
  const css = path.join(root, 'trade', 'theme.css');
  fs.writeFileSync(css, fs.readFileSync(css, 'utf8').replace(/\r?\n/g, '\r\n'));
  check('the test theme.css really has CRLF line endings', fs.readFileSync(css, 'utf8').includes('\r\n'));
  const r = build({ root, shop: 'sample-shop', preview: true });
  check('a trade with a CRLF theme.css builds', r.ok, r.errors);
  if (r.ok) {
    for (const f of ['index.html', 'privacy.html']) check(f + ' is written with LF line endings only', !fs.readFileSync(path.join(r.outDir, f), 'utf8').includes('\r'));
    for (const f of ['poster.html', 'review-card.html']) check(f + ' is written with LF line endings only', !fs.readFileSync(path.join(r.printDir, f), 'utf8').includes('\r'));
  }
});

/* ---------- The copy step in BUILD-A-SKELETON.md ---------- */
section('A new skeleton made by copying core and the starter', () => {
  const sk = path.join(OUT, 'StarterSkeleton');
  fs.rmSync(sk, { recursive: true, force: true });
  fs.cpSync(CORE, path.join(sk, 'core'), { recursive: true });
  fs.cpSync(path.join(CORE, 'starter'), sk, { recursive: true });
  fs.rmSync(path.join(sk, 'README.md'));
  const { execFileSync } = require('child_process');
  let out = '';
  let code = 0;
  try { out = execFileSync(process.execPath, ['build.js', 'sample-shop', '--preview'], { cwd: sk, encoding: 'utf8' }); } catch (e) { code = e.status; out = String(e.stdout) + String(e.stderr); }
  check('the copied skeleton builds a preview from its own core', code === 0 && fs.existsSync(path.join(sk, 'dist', 'preview', 'sample-shop', 'index.html')), out);
  try { execFileSync(process.execPath, ['build.js', 'sample-shop'], { cwd: sk, encoding: 'utf8', stdio: 'pipe' }); code = 0; } catch (e) { code = e.status; }
  check('its live build refuses the sample shop (exit code 1)', code === 1);
  const info = fs.readFileSync(path.join(sk, 'dist', 'preview', 'sample-shop', 'build-info.txt'), 'utf8');
  check('the build records which OuterSkeleton version it used', /outerskeleton core: \d+\.\d+\.\d+/.test(info));
});

const failed = results.filter((r) => !r.ok);
console.log('\nUnit: ' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed');
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'unit-results.json'), JSON.stringify(results, null, 2));
process.exitCode = failed.length ? 1 : 0;
