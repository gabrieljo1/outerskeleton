#!/usr/bin/env node
/* Takes the README screenshots of the demo shop at 390x844 and 1440x900.
   Build it first: npm run demo. Run: node docs/make-screenshots.js */
'use strict';
const path = require('path');
const { chromium } = require('playwright');
const { serve } = require('../tests/server');

const DIST = path.join(__dirname, '..', 'trades', 'phone-repair', 'dist', 'preview');
const shot = (name) => ({ path: path.join(__dirname, name + '.png') });

(async () => {
  const { server, url } = await serve(path.join(DIST, 'demo-shop'));
  const browser = await chromium.launch();
  const open = async (width, height, address) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    await page.clock.setFixedTime(new Date('2027-01-12T11:00:00Z')); // a Tuesday morning, so the shop is open
    await page.goto(address);
    if (width === 794) await page.emulateMedia({ media: 'print' });
    await page.evaluate(() => document.fonts.ready);
    return page;
  };
  const phone = await open(390, 844, url);
  await phone.screenshot(shot('demo-390'));
  await phone.locator('.item-link').first().click();
  await phone.waitForTimeout(500);
  await phone.screenshot(shot('demo-390-detail'));
  await phone.keyboard.press('Escape');
  await phone.locator('#enquiry').evaluate((e) => e.scrollIntoView({ behavior: 'instant' }));
  await phone.locator('label.tile', { hasText: 'Phone' }).click();
  await phone.waitForTimeout(500);
  await phone.screenshot(shot('demo-390-quote'));
  await (await open(1440, 900, url)).screenshot(shot('demo-1440'));
  await (await open(794, 1123, 'file:///' + path.join(DIST, 'demo-shop-print', 'poster.html').replace(/\\/g, '/'))).screenshot(Object.assign({ fullPage: true }, shot('demo-poster')));
  await browser.close();
  server.close();
  console.log('Screenshots written to docs/');
})();
