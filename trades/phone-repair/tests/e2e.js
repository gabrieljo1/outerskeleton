#!/usr/bin/env node
/* Browser tests for the phone repair skeleton. Builds the shops in preview
   mode, serves each on 127.0.0.1 with its _headers applied, and drives
   Playwright's Chromium at 390x844 and 1440x900, JavaScript on and off.
   Any request that would leave the machine is blocked and fails the test.
   Screenshots go to tests/shots/. Run: node tests/e2e.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const jsQR = require('jsqr');
const { serve } = require('../../../tests/server');
const { build: buildShop } = require('../../../core/build');
const rules = require('../trade/rules');
const photos = require('../../../core/lib/photos');
const T = require('./temp-root');

const SHOTS = path.join(__dirname, 'shots');
const OUT = path.join(__dirname, 'out');
fs.rmSync(SHOTS, { recursive: true, force: true });
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: ok ? undefined : detail });
  console.log((ok ? '  PASS ' : '  FAIL ') + name + (ok || detail === undefined ? '' : '  -> ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))));
}
async function section(title, fn) {
  console.log('\n' + title);
  try { await fn(); } catch (e) { check(title + ' (no crash)', false, e.stack.split('\n').slice(0, 4).join(' | ')); }
}
const VIEWPORTS = [{ name: 'phone', width: 390, height: 844 }, { name: 'desktop', width: 1440, height: 900 }];

// Test shops made on the fly: a long name full of markup, and one with the optional screens on.
const tmp = T.make('e2e');
const demoShop = T.readShop('demo-shop');
// The repo's own shops are copied too, because unit.js builds them at the same time.
for (const id of ['demo-shop', 'sample-shop']) tmp.addShop(id, T.readShop(id), id === 'demo-shop' ? id : null);
tmp.addShop('long-name', Object.assign({}, demoShop, {
  name: 'Sample <b>Mobile</b> & <img src=x onerror=alert(1)> Repairs of Sampletown',
  tagline: 'Invented <script>alert(2)</script>',
  items: [{ id: 'x', name: '<img src=x onerror=alert(3)> screen', category: 'phone' }].concat(demoShop.items.slice(1, 3)),
  extra: { priceNote: 'Sample note.', warranty: '<b>90 days</b> on the part we fitted.' }
}), 'demo-shop');
tmp.addShop('extras-on', Object.assign({}, demoShop, {
  name: 'Sample Repairs With Extras',
  whatsapp: '07700 900123',
  extra: {
    priceNote: 'Sample note: prices include VAT.',
    refurbished: { enabled: true, intro: 'Sample phones, invented.', phones: [
      { name: 'Sample Phone 12, 128GB', storage: '128GB', condition: 'Light scratches on the back', price: 199, warranty: '6 months.', sample: true },
      { name: 'Sample Phone 11', condition: 'Like new', sample: true }] },
    weBuy: { enabled: true, text: 'Sample text: we buy working phones. Bring photo ID.' }
  }
}), 'demo-shop');

const SITES = [
  { key: 'demo', root: tmp.root, shop: 'demo-shop' },
  { key: 'sample', root: tmp.root, shop: 'sample-shop' },
  { key: 'long', root: tmp.root, shop: 'long-name' },
  { key: 'extras', root: tmp.root, shop: 'extras-on' }
];

async function newPage(browser, site, opts) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, opts));
  const log = { external: [], errors: [], dialogs: [] };
  await ctx.route(/.*/, (route) => {
    const u = route.request().url();
    if (u.startsWith(site.url) || /^(data|blob|about):/.test(u)) return route.continue();
    log.external.push(u);
    return route.abort();
  });
  if (!(opts && opts.javaScriptEnabled === false)) {
    await ctx.addInitScript(() => {
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
    });
  }
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(String(e)));
  page.on('dialog', (d) => { log.dialogs.push(d.message()); d.dismiss(); });
  return { ctx, page, log };
}

const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const smallTargets = (page) => page.evaluate(() => {
  const sel = '.btn, button:not(.sheet-close):not([hidden]), .chip, .tabs a, .tile span, input[type="text"], textarea, .sheet-close, .foot a, .skip';
  return Array.from(document.querySelectorAll(sel)).filter((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') return false;
    if (el.classList.contains('skip') && r.top < 0) return false;
    return r.width < 43.5 || r.height < 43.5;
  }).map((el) => el.className + ' "' + el.textContent.trim().slice(0, 20) + '"');
});

async function decodeQrSvg(browser, svg) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const data = await p.evaluate(async (svg) => {
    const img = new Image();
    img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 600; c.height = 600;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    x.drawImage(img, 0, 0, 600, 600);
    // Base64, because handing over 1.4 million numbers one by one takes seconds.
    const px = x.getImageData(0, 0, 600, 600).data;
    let bin = '';
    for (let i = 0; i < px.length; i += 8192) bin += String.fromCharCode(...px.subarray(i, i + 8192));
    return btoa(bin);
  }, svg);
  await ctx.close();
  const r = jsQR(new Uint8ClampedArray(Buffer.from(data, 'base64')), 600, 600);
  return r && r.data;
}

function pdfPages(buf) {
  const s = buf.toString('latin1');
  const boxes = [...s.matchAll(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => [+m[3] - +m[1], +m[4] - +m[2]]);
  return { pages: (s.match(/\/Type\s*\/Page[^s]/g) || []).length, box: boxes[0] };
}

(async () => {
  await section('Build shops (preview)', async () => {
    for (const s of SITES) {
      const r = buildShop({ root: s.root, shop: s.shop, preview: true });
      check('preview build ' + s.key, r.ok, r.errors);
      s.dir = r.outDir;
      s.printDir = r.printDir;
      s.shopJson = JSON.parse(fs.readFileSync(path.join(s.root, 'clients', s.shop, 'shop.json'), 'utf8'));
    }
  });

  const browser = await chromium.launch();
  for (const s of SITES) {
    const srv = await serve(s.dir);
    s.url = srv.url;
    s.server = srv.server;
  }
  const [DEMO, SAMPLE, LONG, EXTRAS] = SITES;

  /* ---------- Every site, both sizes ---------- */
  // Side by side: each has its own browser context, and every line names its site and size.
  await Promise.all(SITES.flatMap((s) => VIEWPORTS.map((vp) =>
      section('Site ' + s.key + ' at ' + vp.width + 'x' + vp.height, async () => {
        const { ctx, page, log } = await newPage(browser, s, { viewport: { width: vp.width, height: vp.height } });
        const res = await page.goto(s.url);
        await page.waitForTimeout(250);
        const h = res.headers();
        const L = s.key + ' ' + vp.name + ': ';
        check(L + 'security headers are served', /default-src 'none'/.test(h['content-security-policy'] || '') && h['x-frame-options'] === 'DENY');
        check(L + 'no sideways scrolling', (await noOverflow(page)) <= 0);
        const small = await smallTargets(page);
        check(L + 'touch targets are at least 44x44', small.length === 0, small);
        check(L + 'one h1', (await page.locator('h1').count()) === 1);
        check(L + 'preview strip and noindex', (await page.locator('.preview-strip').isVisible()) && (await page.locator('meta[name="robots"][content*="noindex"]').count()) === 1);
        check(L + 'Repairs is the first screen and the first tab', await page.evaluate(() => document.querySelector('main section').id === 'list' && document.querySelector('.tabs a').textContent === 'Repairs'));
        const hrefs = await page.$$eval('a[href], form[action]', (els) => els.map((e) => e.getAttribute('href') || e.getAttribute('action')));
        const bad = hrefs.filter((u) => !rules.allowedLink(u, s.shopJson));
        check(L + 'every link is WhatsApp, Google Maps, the review page, tel: or this site', bad.length === 0, bad);
        if (vp.name === 'phone') {
          const box = await page.locator('.tabs').boundingBox();
          check(L + 'tab bar sits at the bottom', box && Math.abs(box.y + box.height - vp.height) <= 1);
        }
        await page.screenshot({ path: path.join(SHOTS, s.key + '-' + vp.name + '-top.png') });
        await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 30)); } window.scrollTo({ top: 0, behavior: 'instant' }); });
        await page.waitForTimeout(200);
        await page.screenshot({ path: path.join(SHOTS, s.key + '-' + vp.name + '-full.png'), fullPage: true });
        const badPhotos = await page.evaluate(() => Array.from(document.images).filter((i) => !(i.alt.trim().length > 3 && i.complete && i.naturalWidth > 0)).map((i) => i.outerHTML.slice(0, 200) + ' complete=' + i.complete + ' hidden=' + (i.offsetParent === null)));
        check(L + 'every photo has alt text and decoded', badPhotos.length === 0, badPhotos);
        check(L + 'no console errors', log.errors.length === 0, log.errors);
        check(L + 'no CSP violations', (await page.evaluate(() => window.__csp)).length === 0, await page.evaluate(() => window.__csp));
        check(L + 'no requests leave the machine', log.external.length === 0, log.external);
        check(L + 'no script from shop.json ran', log.dialogs.length === 0, log.dialogs);
        await ctx.close();
      })
  )));

  /* ---------- The demo shop's content ---------- */
  await section('demo-shop content', async () => {
    const { ctx, page } = await newPage(browser, DEMO, { viewport: { width: 390, height: 844 } });
    await page.goto(DEMO.url);
    check('tabs are Repairs, Get a quote, For sale, Visit', JSON.stringify(await page.$$eval('.tabs a', (a) => a.map((x) => x.textContent))) === JSON.stringify(['Repairs', 'Get a quote', 'For sale', 'Visit']));
    const prices = await page.$$eval('#list .item-price', (p) => p.map((x) => x.textContent));
    check('10 repairs, 2 of them "Ask in store", the rest priced', prices.length === 10 && prices.filter((p) => p === 'Ask in store').length === 2 && prices.filter((p) => /^(from )?£\d+$/.test(p)).length === 8, prices);
    const text = await page.evaluate(() => document.body.innerText + ' ' + document.title + ' ' + document.querySelector('meta[name="description"]').content);
    check('no vape or "authorised" wording on the page', !rules.BANNED_WORDS.test(text) && !rules.CLAIM_WORDS.test(text));
    check('the page says its details are invented', /Preview, not live\. Invented details/.test(text));
    check('call button dials the drama number', (await page.locator('.masthead a[href^="tel:"]').getAttribute('href')) === 'tel:01614960142');
    check('WhatsApp button goes to the drama mobile', (await page.locator('.masthead a[href^="https://wa.me/"]').getAttribute('href')) === 'https://wa.me/447700900142');
    check('Visit: how a repair works has 3 steps', (await page.locator('#visit .repair-steps li').count()) === 3);
    check('Visit: the warranty comes with the legal rights line', /90 days on the part we fitted/.test(await page.locator('#visit').textContent()) && /does not affect/.test(await page.locator('#visit .rights').textContent()));
    check('Visit: shows the drawing of the bench', (await page.locator('#visit img').getAttribute('src')) === 'photos/inside.webp');
    check('Visit: Wednesday is a half day and Sunday is closed', JSON.stringify((await page.$$eval('table.hours td', (t) => t.map((x) => x.textContent))).filter((t, i) => i === 2 || i === 6)) === '["9:30am to 1pm","Closed"]');
    check('Visit: the address shows', /3 Invented Row[\s\S]*Sampletown[\s\S]*ZZ99 9ZZ/.test(await page.locator('#directions address').innerText()));
    const maps = await page.locator('#directions a[href^="https://www.google.com/maps/"]').getAttribute('href');
    check('Visit: Google Maps directions to the shop', /destination=.*ZZ99%209ZZ/.test(maps), maps);
    check('Visit: no Apple Maps link', (await page.locator('a[href*="maps.apple.com"]').count()) === 0);
    check('Visit: call button in Find us', (await page.locator('#directions a[href="tel:01614960142"]').count()) === 1);
    await page.locator('.tabs a', { hasText: 'Visit' }).click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SHOTS, 'demo-phone-visit.png') });
    await page.locator('#directions').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, 'demo-phone-find.png') });
    await ctx.close();
  });

  /* ---------- Filters by device ---------- */
  await section('Filter by device', async () => {
    const { ctx, page } = await newPage(browser, DEMO, { viewport: { width: 390, height: 844 } });
    await page.goto(DEMO.url);
    await page.getByRole('button', { name: 'Laptop', exact: true }).click();
    const visible = await page.$$eval('.item', (els) => els.filter((e) => !e.hidden).map((e) => e.dataset.category));
    check('Laptop shows only the 3 laptop repairs', visible.length === 3 && visible.every((c) => c === 'laptop'), visible);
    check('the pressed chip is aria-pressed', (await page.getByRole('button', { name: 'Laptop', exact: true }).getAttribute('aria-pressed')) === 'true');
    check('the count is announced', /3 items shown/.test(await page.locator('[data-filter-status]').textContent()));
    await page.screenshot({ path: path.join(SHOTS, 'demo-phone-filter-laptop.png') });
    await page.getByRole('button', { name: 'All devices' }).click();
    check('All devices shows all 10 again', (await page.$$eval('.item', (els) => els.filter((e) => !e.hidden).length)) === 10);
    await ctx.close();
  });

  /* ---------- Detail sheet ---------- */
  await section('Repair detail sheet', async () => {
    for (const vp of VIEWPORTS) {
      const { ctx, page } = await newPage(browser, DEMO, { viewport: { width: vp.width, height: vp.height } });
      await page.goto(DEMO.url);
      await page.locator('.item-link').first().click();
      const sheet = page.locator('dialog.sheet');
      check(vp.name + ': tapping a repair opens the sheet', await sheet.evaluate((d) => d.open));
      check(vp.name + ': sheet shows the price', (await page.locator('.sheet-price').textContent()) === 'from £55');
      const ask = await page.locator('dialog .ask-link').getAttribute('href');
      check(vp.name + ': "Ask for a price" opens WhatsApp with the repair named', ask === 'https://wa.me/447700900142?text=' + encodeURIComponent('Hello, I would like a price for: Phone screen repair.'), ask);
      await page.screenshot({ path: path.join(SHOTS, 'demo-' + vp.name + '-sheet.png') });
      await page.keyboard.press('Escape');
      check(vp.name + ': Escape closes it and focus returns', !(await sheet.evaluate((d) => d.open)) && (await page.evaluate(() => document.activeElement.classList.contains('item-link'))));
      await ctx.close();
    }
  });

  /* ---------- Get a quote ---------- */
  await section('Get a quote: device, model, fault, then WhatsApp', async () => {
    const { ctx, page, log } = await newPage(browser, DEMO, { viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
    await page.goto(DEMO.url + '#enquiry');
    const form = page.locator('form.enquiry');
    check('step 1 of 4', (await page.locator('[data-step-count]').textContent()) === 'Step 1 of 4');
    check('device choices are Phone, Tablet, Laptop', JSON.stringify(await page.$$eval('fieldset[data-id="device"] .tile span', (s) => s.map((x) => x.textContent))) === '["Phone","Tablet","Laptop"]');
    await page.locator('[data-next]').click();
    check('Next without a device shows an error', await page.locator('#q-device-err').isVisible());
    await form.locator('label.tile', { hasText: 'Phone' }).click();
    await page.locator('[data-next]').click();
    await page.locator('[data-next]').click();
    check('the model is required', await page.locator('#q-model-err').isVisible());
    await page.locator('#q-model').fill('iPhone 13 <mini> & case');
    await page.keyboard.press('Enter');
    check('Enter moves on to the fault', (await page.locator('[data-step-count]').textContent()) === 'Step 3 of 4');
    await form.locator('label.tile', { hasText: 'Cracked or broken screen' }).click();
    await page.screenshot({ path: path.join(SHOTS, 'demo-phone-quote-fault.png') });
    await page.locator('[data-next]').click();
    const msg = await page.locator('[data-message]').textContent();
    const expected = 'Hello, I would like a repair quote.\nDevice: Phone\nModel: iPhone 13 <mini> & case\nProblem: Cracked or broken screen';
    check('the message is written', msg === expected, msg);
    const href = await page.locator('[data-open-wa]').getAttribute('href');
    check('Open WhatsApp carries it to the shop', href === 'https://wa.me/447700900142?text=' + encodeURIComponent(expected), href);
    await page.screenshot({ path: path.join(SHOTS, 'demo-phone-quote-review.png') });
    await page.locator('[data-copy]').click();
    await page.waitForTimeout(200);
    check('Copy message copies it', (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n') === expected);
    check('nothing was sent anywhere', log.external.length === 0, log.external);
    await ctx.close();
  });

  /* ---------- Open now ---------- */
  await section('Open now (clock set, UK time)', async () => {
    const cases = [
      ['2027-01-13T12:30:00Z', 'Open now. Closes 1pm.', 'wed'], // half day
      ['2027-01-13T14:00:00Z', 'Closed now. Opens tomorrow at 9:30am.', 'wed'],
      ['2027-01-14T19:00:00Z', 'Open now. Closes 7:30pm.', 'thu'], // late opening
      ['2027-07-13T08:45:00Z', 'Open now. Closes 6pm.', 'tue'] // 9:45am in British Summer Time
    ];
    for (const [iso, text, day] of cases) {
      const { ctx, page } = await newPage(browser, DEMO, { viewport: { width: 390, height: 844 } });
      await page.clock.setFixedTime(new Date(iso));
      await page.goto(DEMO.url);
      const got = await page.locator('.open-status').textContent();
      check(iso + ': "' + text + '"', got === text, got);
      check(iso + ': today\'s row is marked', (await page.locator('.hours tr.is-today').getAttribute('data-day')) === day);
      await ctx.close();
    }
  });

  /* ---------- Optional screens ---------- */
  await section('Optional screens switched on', async () => {
    const { ctx, page } = await newPage(browser, EXTRAS, { viewport: { width: 390, height: 844 } });
    await page.goto(EXTRAS.url);
    check('tabs add For sale and We buy', JSON.stringify(await page.$$eval('.tabs a', (a) => a.map((x) => x.textContent))) === JSON.stringify(['Repairs', 'Get a quote', 'For sale', 'We buy', 'Visit']));
    check('a refurbished phone shows its price and condition', /£199/.test(await page.locator('#refurbished').textContent()) && /Light scratches/.test(await page.locator('#refurbished').textContent()));
    check('a refurbished phone with no price shows "Ask in store"', (await page.locator('#refurbished .item-price').nth(1).textContent()) === 'Ask in store');
    check('the warranty line says legal rights are not affected', /does not affect/.test(await page.locator('#refurbished .phone-warranty').first().textContent()));
    check('the price note shows under the list', (await page.locator('.price-note').textContent()) === 'Sample note: prices include VAT.');
    check('"Ask what we would pay" opens WhatsApp', /^https:\/\/wa\.me\/447700900123\?text=/.test(await page.locator('#we-buy a').getAttribute('href')));
    await page.locator('#refurbished').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, 'extras-phone-refurbished.png') });
    await ctx.close();
  });

  /* ---------- Escaping and long names ---------- */
  await section('Long names and markup in shop.json', async () => {
    const { ctx, page, log } = await newPage(browser, LONG, { viewport: { width: 390, height: 844 } });
    await page.goto(LONG.url);
    check('markup in the name shows as text', (await page.locator('h1').textContent()).includes('<b>Mobile</b>') && (await page.locator('h1 b, h1 img').count()) === 0);
    check('markup in the warranty shows as text', (await page.locator('#visit').textContent()).includes('<b>90 days</b>'));
    check('the long name stays inside the screen', await page.evaluate(() => document.querySelector('h1').getBoundingClientRect().right <= window.innerWidth));
    check('no script ran', log.dialogs.length === 0, log.dialogs);
    await ctx.close();
  });

  /* ---------- JavaScript off ---------- */
  await section('JavaScript off', async () => {
    for (const s of [DEMO, EXTRAS]) {
      for (const vp of VIEWPORTS) {
        const { ctx, page, log } = await newPage(browser, s, { viewport: { width: vp.width, height: vp.height }, javaScriptEnabled: false });
        await page.goto(s.url);
        const L = s.key + ' ' + vp.name + ' no-JS: ';
        const ids = ['list', 'enquiry', 'refurbished', 'visit', 'hours', 'directions'].concat(s === EXTRAS ? ['we-buy'] : []);
        check(L + 'every block shows', await page.evaluate((ids) => ids.every((id) => { const el = document.getElementById(id); return el && el.offsetHeight > 0; }), ids));
        check(L + 'repair details show inline', await page.locator('.item-more').first().isVisible());
        check(L + 'the one-box WhatsApp form shows', await page.locator('form.nojs-enquiry').isVisible());
        check(L + 'the stepped form and filters are hidden, every repair shows', (await page.locator('form.enquiry').isHidden()) && (await page.locator('.filters').isHidden()) && (await page.locator('.item').count()) === 10);
        check(L + 'no sideways scrolling', (await noOverflow(page)) <= 0);
        check(L + 'no requests leave the machine', log.external.length === 0, log.external);
        await page.screenshot({ path: path.join(SHOTS, s.key + '-' + vp.name + '-nojs-full.png'), fullPage: true });
        await ctx.close();
      }
    }
  });

  /* ---------- Keyboard and motion ---------- */
  await section('Keyboard and reduced motion', async () => {
    const { ctx, page } = await newPage(browser, DEMO, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(DEMO.url);
    await page.keyboard.press('Tab');
    check('first Tab lands on the skip link', await page.evaluate(() => document.activeElement.classList.contains('skip')));
    check('focus is visible (3px outline)', /solid 3px/.test(await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle + ' ' + s.outlineWidth; })));
    check('reduced motion turns off smooth scrolling', (await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)) === 'auto');
    let hidden = 0;
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      hidden += await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.width === 0 && r.height === 0 ? 1 : 0; });
    }
    check('30 Tab presses never land on an invisible element', hidden === 0, hidden);
    await ctx.close();
  });

  /* ---------- Privacy page and photos ---------- */
  await section('Privacy page and photos as served', async () => {
    const { ctx, page, log } = await newPage(browser, DEMO, { viewport: { width: 390, height: 844 } });
    await page.goto(DEMO.url + 'privacy.html');
    check('privacy page loads with the check note in preview', await page.locator('.check-note').isVisible());
    check('no errors or CSP violations', (await page.evaluate(() => window.__csp)).length === 0 && log.errors.length === 0, log.errors);
    await page.screenshot({ path: path.join(SHOTS, 'demo-phone-privacy.png'), fullPage: true });
    await ctx.close();
    for (const f of fs.readdirSync(path.join(DEMO.dir, 'photos'))) {
      const res = await fetch(DEMO.url + 'photos/' + f);
      const buf = Buffer.from(await res.arrayBuffer());
      check('served ' + f + ' carries no metadata', res.ok && !photos.hasMetadata(buf));
    }
  });

  /* ---------- Print ---------- */
  await section('Print: A4 poster and A6 review card', async () => {
    for (const s of [DEMO, SAMPLE, LONG]) {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const errs = [];
      page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      for (const [file, size, target, label] of [['poster.html', [595.28, 841.89], s.shopJson.url, 'A4 poster'], ['review-card.html', [297.64, 419.53], s.shopJson.reviewUrl, 'A6 card']]) {
        await page.goto('file:///' + path.join(s.printDir, file).replace(/\\/g, '/'));
        await page.screenshot({ path: path.join(SHOTS, s.key + '-print-' + file.replace('.html', '.png')), fullPage: true });
        const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
        fs.writeFileSync(path.join(OUT, s.key + '-' + file.replace('.html', '.pdf')), pdf);
        const info = pdfPages(pdf);
        check(s.key + ' ' + label + ' prints on one page of the right size', info.pages === 1 && info.box && Math.abs(info.box[0] - size[0]) < 2 && Math.abs(info.box[1] - size[1]) < 2, info);
        if (target) {
          const svg = await page.locator('svg.qr').evaluate((e) => e.outerHTML);
          check(s.key + ' ' + label + ' QR scans to ' + target, (await decodeQrSvg(browser, svg)) === target);
        } else {
          check(s.key + ' ' + label + ' says where the QR code will go (no link set yet)', await page.locator('.qr-missing').isVisible());
        }
        check(s.key + ' ' + label + ' shows the preview strip', await page.locator('.preview-strip').isVisible());
      }
      check(s.key + ' print pages have no errors', errs.length === 0, errs);
      await ctx.close();
    }
  });

  for (const s of SITES) s.server.close();
  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log('\nBrowser: ' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed');
  fs.writeFileSync(path.join(OUT, 'e2e-results.json'), JSON.stringify(results, null, 2));
  process.exitCode = failed.length ? 1 : 0;
})();
