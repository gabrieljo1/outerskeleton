#!/usr/bin/env node
/* Browser tests. Builds the fixture shops, serves each one on 127.0.0.1 with
   its _headers applied, and uses Playwright's Chromium (from the shared
   Playwright cache, no download) to check them at 390x844 and 1440x900, with
   JavaScript on and off. Any request that would leave the machine is blocked
   and counted as a failure. Screenshots go to tests/shots/.
   Run: node tests/e2e.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const jsQR = require('jsqr');
const { serve } = require('./server');
const { build } = require('../core/build');
const photos = require('../core/lib/photos');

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
// unit.js builds the fixtures at the same time, so this suite works on its own copy.
const FIXTURES = path.join(OUT, 'e2e-fixtures');
fs.rmSync(FIXTURES, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, 'fixtures'), FIXTURES, { recursive: true, filter: (p) => !p.split(path.sep).includes('dist') });
const fixture = (p) => path.join(FIXTURES, p);
const VIEWPORTS = [{ name: 'phone', width: 390, height: 844 }, { name: 'desktop', width: 1440, height: 900 }];

const SITES = [
  { key: 'a', root: fixture('trade-a'), shop: 'sample-shop' },
  { key: 'b', root: fixture('trade-b'), shop: 'sample-shop' },
  { key: 'long', root: fixture('trade-a'), shop: 'long-name' }
];

/* Records anything the page tries to fetch from outside 127.0.0.1, CSP
   violations, console errors and alert() calls. */
async function newPage(browser, site, opts) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, opts));
  const log = { external: [], csp: [], errors: [], dialogs: [] };
  await ctx.route(/.*/, (route) => {
    const u = route.request().url();
    if (u.startsWith(site.url) || /^(data|blob|about):/.test(u)) return route.continue();
    log.external.push(u);
    return route.abort();
  });
  if (opts && opts.javaScriptEnabled === false) {
    // no init script possible without JS
  } else {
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

async function noOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

async function smallTargets(page) {
  return page.evaluate(() => {
    const sel = '.btn, button:not(.sheet-close):not([hidden]), .chip, .tabs a, .tile span, input[type="text"], textarea, .sheet-close, .foot a, .skip';
    return Array.from(document.querySelectorAll(sel)).filter((el) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || st.visibility === 'hidden') return false;
      if (el.classList.contains('skip') && r.top < 0) return false;
      return r.width < 44 - 0.5 || r.height < 44 - 0.5;
    }).map((el) => el.className + ' "' + el.textContent.trim().slice(0, 20) + '" ' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height));
  });
}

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
  const pages = (s.match(/\/Type\s*\/Page[^s]/g) || []).length;
  return { pages, box: boxes[0] };
}

(async () => {
  // Build every fixture fresh, in preview mode.
  await section('Build fixtures', async () => {
    for (const s of SITES) {
      const r = build({ root: s.root, shop: s.shop, preview: true });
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
  const A = SITES[0], B = SITES[1], LONG = SITES[2];

  /* ---------- Every site, both sizes ---------- */
  // Side by side: each has its own browser context, and every line names its site and size.
  await Promise.all(SITES.flatMap((s) => VIEWPORTS.map((vp) =>
      section('Site ' + s.key + ' at ' + vp.width + 'x' + vp.height, async () => {
        const { ctx, page, log } = await newPage(browser, s, { viewport: { width: vp.width, height: vp.height } });
        const res = await page.goto(s.url);
        await page.waitForTimeout(250);
        const h = res.headers();
        check(s.key + ' ' + vp.name + ': security headers are served from _headers', /default-src 'none'/.test(h['content-security-policy'] || '') && h['x-frame-options'] === 'DENY' && h['x-content-type-options'] === 'nosniff');
        check(s.key + ' ' + vp.name + ': no sideways scrolling', (await noOverflow(page)) <= 0);
        const small = await smallTargets(page);
        check(s.key + ' ' + vp.name + ': touch targets are at least 44x44', small.length === 0, small);
        check(s.key + ' ' + vp.name + ': one h1', (await page.locator('h1').count()) === 1);
        check(s.key + ' ' + vp.name + ': every image has alt text', await page.evaluate(() => Array.from(document.images).every((i) => i.alt && i.alt.trim().length > 3)));
        check(s.key + ' ' + vp.name + ': photos load', await page.evaluate(() => Array.from(document.images).every((i) => !i.loading || i.complete)));
        check(s.key + ' ' + vp.name + ': preview strip shows', await page.locator('.preview-strip').isVisible());
        check(s.key + ' ' + vp.name + ': noindex meta is present', (await page.locator('meta[name="robots"][content*="noindex"]').count()) === 1);
        // Tab bar
        const tabs = page.locator('.tabs');
        if (vp.name === 'phone') {
          const box = await tabs.boundingBox();
          check(s.key + ' phone: tab bar sits at the bottom', box && Math.abs(box.y + box.height - vp.height) <= 1);
        }
        await page.screenshot({ path: path.join(SHOTS, s.key + '-' + vp.name + '-top.png') });
        await page.screenshot({ path: path.join(SHOTS, s.key + '-' + vp.name + '-full.png'), fullPage: true });
        // Load every lazy photo by scrolling, then check they decoded.
        await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 30)); } window.scrollTo({ top: 0, behavior: 'instant' }); });
        await page.waitForTimeout(200);
        check(s.key + ' ' + vp.name + ': all photos decoded', await page.evaluate(() => Array.from(document.images).every((i) => i.complete && i.naturalWidth > 0)));
        check(s.key + ' ' + vp.name + ': no console errors', log.errors.length === 0, log.errors);
        check(s.key + ' ' + vp.name + ': no CSP violations', (await page.evaluate(() => window.__csp)).length === 0, await page.evaluate(() => window.__csp));
        check(s.key + ' ' + vp.name + ': no requests leave the machine', log.external.length === 0, log.external);
        check(s.key + ' ' + vp.name + ': no script from shop.json ran', log.dialogs.length === 0, log.dialogs);
        await ctx.close();
      })
  )));

  /* ---------- Escaping and long names ---------- */
  await section('Long names and markup in shop.json', async () => {
    const { ctx, page, log } = await newPage(browser, LONG, { viewport: { width: 390, height: 844 } });
    await page.goto(LONG.url);
    const h1 = await page.locator('h1').textContent();
    check('markup in the shop name shows as text', h1.includes('<b>Ltd</b>'));
    check('no <b> element was created from the name', (await page.locator('h1 b').count()) === 0);
    check('no <img> was created from an item name', (await page.locator('.item-name img').count()) === 0);
    check('the long name stays inside the screen', await page.evaluate(() => { const r = document.querySelector('h1').getBoundingClientRect(); return r.right <= window.innerWidth; }));
    const h1Height = await page.evaluate(() => document.querySelector('h1').getBoundingClientRect().height);
    check('the long name takes less than half the first screen', h1Height < 844 / 2, h1Height);
    await page.locator('.item-link').first().click();
    check('the sheet shows the escaped item name as text', (await page.locator('#sheet-title').textContent()).startsWith('<img src=x'));
    check('no script ran', log.dialogs.length === 0, log.dialogs);
    await ctx.close();
  });

  /* ---------- Filters ---------- */
  await section('Filters', async () => {
    const { ctx, page } = await newPage(browser, A, { viewport: { width: 390, height: 844 } });
    await page.goto(A.url);
    await page.getByRole('button', { name: 'Large jobs' }).click();
    const visible = await page.$$eval('.item', (els) => els.filter((e) => !e.hidden).map((e) => e.dataset.category));
    check('Large jobs shows only large items', visible.length === 2 && visible.every((c) => c === 'large'), visible);
    check('the pressed chip is marked aria-pressed', (await page.getByRole('button', { name: 'Large jobs' }).getAttribute('aria-pressed')) === 'true');
    check('the item count is announced', /2 items shown/.test(await page.locator('[data-filter-status]').textContent()));
    await page.screenshot({ path: path.join(SHOTS, 'a-phone-filter.png') });
    await page.getByRole('button', { name: 'All', exact: true }).click();
    check('All shows everything again', (await page.$$eval('.item', (els) => els.filter((e) => !e.hidden).length)) === 4);
    await ctx.close();
  });

  /* ---------- Detail sheet ---------- */
  await section('Detail sheet', async () => {
    for (const vp of VIEWPORTS) {
      const { ctx, page } = await newPage(browser, A, { viewport: { width: vp.width, height: vp.height } });
      await page.goto(A.url);
      const link = page.locator('.item-link').first();
      await link.click();
      const sheet = page.locator('dialog.sheet');
      check(vp.name + ': clicking an item opens the sheet', await sheet.evaluate((d) => d.open));
      check(vp.name + ': sheet title is the item name', (await page.locator('#sheet-title').textContent()) === 'Quick check');
      check(vp.name + ': focus moves into the sheet', await page.evaluate(() => document.activeElement && document.activeElement.id === 'sheet-title'));
      const ask = await page.locator('dialog .ask-link').getAttribute('href');
      check(vp.name + ': "Ask about this" opens WhatsApp with the item named', ask === 'https://wa.me/447700900123?text=' + encodeURIComponent('Hello, I would like to ask about Quick check.'));
      check(vp.name + ': address shows the item', page.url().endsWith('#item-quick-check'));
      await page.screenshot({ path: path.join(SHOTS, 'a-' + vp.name + '-sheet.png') });
      await page.keyboard.press('Escape');
      check(vp.name + ': Escape closes the sheet', !(await sheet.evaluate((d) => d.open)));
      check(vp.name + ': focus returns to the item', await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('item-link')));
      // Keyboard open
      await page.keyboard.press('Enter');
      check(vp.name + ': Enter on a focused item opens the sheet', await sheet.evaluate((d) => d.open));
      await page.locator('.sheet-close').click();
      check(vp.name + ': the close button closes it', !(await sheet.evaluate((d) => d.open)));
      if (vp.name === 'phone') {
        await link.click();
        const g = await page.locator('.sheet-grab').boundingBox();
        await page.mouse.move(g.x + 40, g.y + 20);
        await page.mouse.down();
        await page.mouse.move(g.x + 40, g.y + 140, { steps: 6 });
        await page.mouse.up();
        check('phone: swiping down closes the sheet', !(await sheet.evaluate((d) => d.open)));
      }
      // Deep link
      await page.goto(A.url + '#item-big-job');
      await sheet.and(page.locator('[open]')).waitFor({ timeout: 2000 }).catch(() => {}); // hashchange fires just after goto returns
      check(vp.name + ': a link to #item-big-job opens that item', (await sheet.evaluate((d) => d.open)) && (await page.locator('#sheet-title').textContent()) === 'Big job');
      await ctx.close();
    }
  });

  /* ---------- Stepped enquiry ---------- */
  await section('Stepped enquiry form', async () => {
    const { ctx, page, log } = await newPage(browser, A, { viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
    await page.goto(A.url + '#enquiry');
    const form = page.locator('form.enquiry');
    check('step count shows 1 of 5', (await page.locator('[data-step-count]').textContent()) === 'Step 1 of 5');
    check('the Back button is hidden on step 1', await page.locator('[data-back]').isHidden());
    await page.locator('[data-next]').click();
    check('Next without an answer shows an error', await page.locator('#q-topic-err').isVisible());
    check('the error is linked to the fieldset', (await page.locator('fieldset[data-id="topic"]').getAttribute('aria-describedby')) === 'q-topic-err');
    check('the inputs are marked invalid', (await page.locator('input[name="q-topic"][aria-invalid="true"]').count()) > 0);
    await page.screenshot({ path: path.join(SHOTS, 'a-phone-enquiry-error.png') });
    await form.locator('label.tile', { hasText: 'Standard job' }).click();
    check('choosing clears the error', await page.locator('#q-topic-err').isHidden());
    await page.locator('[data-next]').click();
    check('step 2 shows and its legend has focus', await page.evaluate(() => document.activeElement.tagName === 'LEGEND' && document.activeElement.textContent.startsWith('Tell us')));
    await page.locator('#q-detail').fill('It makes a noise & stops <sometimes>.');
    await page.locator('[data-next]').click();
    await page.locator('[data-back]').click();
    check('Back keeps what was typed', (await page.locator('#q-detail').inputValue()) === 'It makes a noise & stops <sometimes>.');
    await page.locator('[data-next]').click();
    await page.locator('#q-when').fill('Saturday');
    await page.keyboard.press('Enter');
    check('Enter moves to the next step', (await page.locator('[data-step-count]').textContent()) === 'Step 4 of 5');
    await page.locator('#q-name').fill('Sam');
    await page.locator('[data-next]').click();
    const msg = await page.locator('[data-message]').textContent();
    const expected = 'Hello.\nI am asking about: Standard job\nIt makes a noise & stops <sometimes>.\nWhen: Saturday\nMy name is Sam.';
    check('the review step shows the written message', msg === expected, msg);
    const href = await page.locator('[data-open-wa]').getAttribute('href');
    check('Open WhatsApp carries the message', href === 'https://wa.me/447700900123?text=' + encodeURIComponent(expected), href);
    await page.screenshot({ path: path.join(SHOTS, 'a-phone-enquiry-review.png') });
    await page.locator('[data-copy]').click();
    await page.waitForTimeout(200);
    const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n'); // Windows clipboard uses CRLF
    check('Copy message copies it', copied === expected, copied);
    check('a toast confirms the copy', (await page.locator('.toast-text').textContent()) === 'Message copied.' && (await page.locator('.toast').isVisible()));
    check('nothing was sent anywhere', log.external.length === 0, log.external);
    await ctx.close();

    // Trade B: two required steps and its own greeting.
    const b = await newPage(browser, B, { viewport: { width: 1440, height: 900 } });
    await b.page.goto(B.url + '#enquiry');
    await b.page.locator('form.enquiry').locator('label.tile', { hasText: 'Big job' }).click();
    await b.page.locator('[data-next]').click();
    await b.page.locator('[data-next]').click();
    check('trade B: a required text step stops on empty', await b.page.locator('#q-question-err').isVisible());
    await b.page.locator('#q-question').fill('Is it in stock?');
    await b.page.locator('[data-next]').click();
    check('trade B: its own greeting is used', (await b.page.locator('[data-message]').textContent()) === 'Hi.\nItem: Big job\nIs it in stock?');
    await b.ctx.close();
  });

  /* ---------- Open now ---------- */
  await section('Open now (clock set)', async () => {
    const cases = [
      ['2026-12-11T10:00:00Z', 'Open now. Closes 1pm.', 'fri'],
      ['2026-12-11T23:30:00Z', 'Open now. Closes 2am.', 'fri'],
      ['2026-12-12T01:30:00Z', 'Open now. Closes 2am.', 'sat'],
      ['2026-12-14T12:00:00Z', 'Closed now. Opens tomorrow at 9am.', 'mon'],
      ['2026-12-25T12:00:00Z', 'Closed now. Opens tomorrow at 10am.', 'fri']
    ];
    for (const [iso, text, day] of cases) {
      const { ctx, page } = await newPage(browser, A, { viewport: { width: 390, height: 844 } });
      await page.clock.setFixedTime(new Date(iso));
      await page.goto(A.url);
      const got = await page.locator('.open-status').textContent();
      check(iso + ': "' + text + '"', got === text, got);
      check(iso + ': today\'s row is marked', (await page.locator('.hours tr.is-today').getAttribute('data-day')) === day);
      if (iso === '2026-12-11T23:30:00Z') {
        await page.locator('#hours').scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(SHOTS, 'a-phone-hours.png') });
      }
      await ctx.close();
    }
  });

  /* ---------- JavaScript off ---------- */
  await section('JavaScript off', async () => {
    for (const s of [A, B]) {
      for (const vp of VIEWPORTS) {
        const { ctx, page, log } = await newPage(browser, s, { viewport: { width: vp.width, height: vp.height }, javaScriptEnabled: false });
        await page.goto(s.url);
        const label = s.key + ' ' + vp.name + ' no-JS: ';
        check(label + 'every block shows', await page.evaluate(() => ['list', 'enquiry', 'hours', 'directions'].every((id) => { const el = document.getElementById(id); return el && el.offsetHeight > 0; })));
        check(label + 'item details show inline', await page.locator('.item-more').first().isVisible());
        check(label + 'the one-box WhatsApp form shows', await page.locator('form.nojs-enquiry').isVisible() && (await page.locator('form.nojs-enquiry').getAttribute('action')) === 'https://wa.me/447700900123');
        check(label + 'the stepped form is hidden', await page.locator('form.enquiry').isHidden());
        check(label + 'filters are hidden (all items show)', (await page.locator('.filters').isHidden()) && (await page.locator('.item').count()) === 4);
        check(label + 'hours table shows', await page.locator('table.hours').isVisible());
        check(label + 'no sideways scrolling', (await noOverflow(page)) <= 0);
        check(label + 'no requests leave the machine', log.external.length === 0, log.external);
        await page.screenshot({ path: path.join(SHOTS, s.key + '-' + vp.name + '-nojs-full.png'), fullPage: true });
        await ctx.close();
      }
    }
  });

  /* ---------- Keyboard and motion ---------- */
  await section('Keyboard and reduced motion', async () => {
    const { ctx, page } = await newPage(browser, A, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(A.url);
    await page.keyboard.press('Tab');
    check('first Tab lands on the skip link', await page.evaluate(() => document.activeElement.classList.contains('skip')));
    check('the skip link is visible when focused', await page.evaluate(() => document.activeElement.getBoundingClientRect().top >= 0));
    const outline = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle + ' ' + s.outlineWidth; });
    check('focus is visible (3px outline)', /solid 3px/.test(outline), outline);
    await page.keyboard.press('Enter');
    check('the skip link moves focus to main', await page.evaluate(() => location.hash === '#main'));
    check('reduced motion turns off smooth scrolling', (await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)) === 'auto');
    // Tab through the page: focus never lands on something hidden under the tab bar
    let hidden = 0;
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      hidden += await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.width === 0 && r.height === 0 ? 1 : 0; });
    }
    check('30 Tab presses never land on an invisible element', hidden === 0, hidden);
    await ctx.close();
  });

  /* ---------- Privacy page ---------- */
  await section('Privacy page', async () => {
    const { ctx, page, log } = await newPage(browser, A, { viewport: { width: 390, height: 844 } });
    await page.goto(A.url + 'privacy.html');
    check('privacy page loads with the check note in preview', await page.locator('.check-note').isVisible());
    check('it says there are no cookies or analytics', /does not use cookies, analytics or tracking/.test(await page.textContent('main')));
    check('no CSP violations or errors', (await page.evaluate(() => window.__csp)).length === 0 && log.errors.length === 0, log.errors);
    await page.screenshot({ path: path.join(SHOTS, 'a-phone-privacy.png'), fullPage: true });
    await ctx.close();
  });

  /* ---------- Photos as served ---------- */
  await section('Photos as served', async () => {
    for (const f of fs.readdirSync(path.join(A.dir, 'photos'))) {
      const res = await fetch(A.url + 'photos/' + f);
      const buf = Buffer.from(await res.arrayBuffer());
      check('served ' + f + ' carries no location metadata', res.ok && !photos.hasMetadata(buf));
    }
  });

  /* ---------- Print pages ---------- */
  await section('Print: A4 poster and A6 review card', async () => {
    for (const s of [A, B, LONG]) {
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
        check(s.key + ' ' + label + ' prints on one page', info.pages === 1, info);
        check(s.key + ' ' + label + ' is the right paper size', info.box && Math.abs(info.box[0] - size[0]) < 2 && Math.abs(info.box[1] - size[1]) < 2, info.box);
        const svg = await page.locator('svg.qr').evaluate((e) => e.outerHTML);
        check(s.key + ' ' + label + ' QR scans to ' + target, (await decodeQrSvg(browser, svg)) === target);
        check(s.key + ' ' + label + ' shows the preview strip', await page.locator('.preview-strip').isVisible());
      }
      check(s.key + ' print pages have no errors', errs.length === 0, errs);
      await ctx.close();
    }
  });

  /* ---------- Shop photos and map links (0.2.0) ---------- */
  await section('Shop photos and map links', async () => {
    for (const vp of VIEWPORTS) {
      const a = await newPage(browser, A, { viewport: { width: vp.width, height: vp.height } });
      await a.page.goto(A.url + '#directions');
      const img = a.page.locator('#directions .shop-photo img');
      await img.scrollIntoViewIfNeeded();
      check('a ' + vp.name + ': the address photo shows in Find us and loads', (await img.isVisible()) && (await img.evaluate((i) => i.complete && i.naturalWidth > 0)));
      check('a ' + vp.name + ': the photo fits the screen', await img.evaluate((i) => i.getBoundingClientRect().right <= window.innerWidth));
      check('a ' + vp.name + ': Google and Apple Maps buttons (default)', (await a.page.locator('#directions a[href^="https://www.google.com/maps/"]').count()) === 1 && (await a.page.locator('#directions a[href^="https://maps.apple.com/"]').count()) === 1);
      await a.page.screenshot({ path: path.join(SHOTS, 'a-' + vp.name + '-directions-photo.png') });
      await a.ctx.close();
      const b = await newPage(browser, B, { viewport: { width: vp.width, height: vp.height } });
      await b.page.goto(B.url + '#notice');
      const nimg = b.page.locator('#notice .shop-photo img');
      await nimg.scrollIntoViewIfNeeded();
      check('b ' + vp.name + ': a trade block shows its shop photo', (await nimg.isVisible()) && (await nimg.evaluate((i) => i.complete && i.naturalWidth > 0)));
      check('b ' + vp.name + ': only a Google Maps button (mapLinks ["google"])', (await b.page.locator('a[href^="https://maps.apple.com/"]').count()) === 0 && (await b.page.locator('#directions a.btn-brand[href^="https://www.google.com/maps/"]').count()) === 1);
      await b.ctx.close();
    }
  });

  /* ---------- CRLF theme.css (0.2.1) ---------- */
  await section('A theme.css saved with Windows line endings', async () => {
    const root = path.join(OUT, 'crlf-e2e');
    fs.rmSync(root, { recursive: true, force: true });
    fs.cpSync(fixture('trade-b'), root, { recursive: true, filter: (p) => !p.includes(path.sep + 'dist') });
    const css = path.join(root, 'trade', 'theme.css');
    fs.writeFileSync(css, fs.readFileSync(css, 'utf8').replace(/\r?\n/g, '\r\n'));
    const r = build({ root, shop: 'sample-shop', preview: true });
    check('it builds', r.ok, r.errors);
    const site = { url: null };
    const srv = await serve(r.outDir);
    site.url = srv.url;
    const { ctx, page, log } = await newPage(browser, site, { viewport: { width: 390, height: 844 } });
    await page.goto(site.url);
    check('no CSP violations (the styles are not blocked)', (await page.evaluate(() => window.__csp)).length === 0 && log.errors.length === 0, log.errors);
    check('the theme is applied', (await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(17, 19, 24)');
    await ctx.close();
    srv.server.close();
  });

  /* ---------- Two trades look different ---------- */
  await section('Two trades do not look like one site recoloured', async () => {
    const styles = [];
    for (const s of [A, B]) {
      const { ctx, page } = await newPage(browser, s, { viewport: { width: 390, height: 844 } });
      await page.goto(s.url);
      styles.push(await page.evaluate(() => {
        const h1 = getComputedStyle(document.querySelector('h1'));
        const item = getComputedStyle(document.querySelector('.item'));
        const btn = getComputedStyle(document.querySelector('.btn'));
        return { stretch: h1.fontStretch, transform: h1.textTransform, weight: h1.fontWeight, itemDisplay: item.display + '/' + item.borderTopWidth, radius: btn.borderTopLeftRadius, headerBg: getComputedStyle(document.querySelector('.masthead')).backgroundColor };
      }));
      await ctx.close();
    }
    const diffs = Object.keys(styles[0]).filter((k) => styles[0][k] !== styles[1][k]);
    check('heading width, case, weight, list layout, corners and header all differ', diffs.length >= 5, { a: styles[0], b: styles[1] });
  });

  for (const s of SITES) s.server.close();
  await browser.close();

  const failed = results.filter((r) => !r.ok);
  console.log('\nBrowser: ' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed');
  fs.writeFileSync(path.join(OUT, 'e2e-results.json'), JSON.stringify(results, null, 2));
  process.exitCode = failed.length ? 1 : 0;
})();
