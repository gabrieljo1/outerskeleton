#!/usr/bin/env node
/* Trade rule tests, no browser. One passing and one failing case for every
   rule in trade/validate.js and trade/rules.js, plus whole builds.
   Run: node tests/unit.js */
'use strict';
const fs = require('fs');
const path = require('path');
const validate = require('../trade/validate');
const rules = require('../trade/rules');
const { build: buildShop } = require('../../../core/build');
const core = require('../../../core/lib/validate');
const TRADE = require('../trade/trade.json');
const T = require('./temp-root');

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) pass++; else fail++;
  console.log((ok ? '  PASS ' : '  FAIL ') + name + (ok || detail === undefined ? '' : '  -> ' + JSON.stringify(detail)));
}
function section(t) { console.log('\n' + t); }
const preview = { mode: 'preview', preview: true };
const live = { mode: 'live', preview: false };
const base = () => ({ name: 'Sample Vape & Phone Repairs', description: 'Phone repairs.', items: [], extra: {} });
const has = (list, re) => list.some((e) => re.test(e));

section('No vape wording outside the shop name');
check('"Vape" in the shop name is allowed', validate(base(), preview).errors.length === 0, validate(base(), preview).errors);
let s = base(); s.description = 'Phones and vapes.';
check('"vapes" in the description stops the build', has(validate(s, preview).errors, /description: mentions vapes/));
s = base(); s.items = [{ id: 'a', name: 'Screen', summary: 'Also E-liquid refills' }];
check('"E-liquid" in an item stops the build', has(validate(s, preview).errors, /items\[0\]\.summary/));
s = base(); s.tagline = 'NICOTINE pouches';
check('"NICOTINE" in capitals stops the build', has(validate(s, preview).errors, /tagline/));
s = base(); s.items = [{ id: 'a', name: 'Screen', photo: 'vape-wall.jpg', alt: 'A wall' }];
check('a photo file named after vapes stops the build', has(validate(s, preview).errors, /items\[0\]\.photo/));

section('No "authorised repairer" wording');
s = base(); s.tagline = 'Authorised repairer';
check('"Authorised repairer" stops the build', has(validate(s, preview).errors, /claims an approval/));
s = base(); s.description = 'An Apple Authorized Service Provider.';
check('"Authorized" (US spelling) stops the build', has(validate(s, preview).errors, /claims an approval/));
s = base(); s.description = 'Approved repair centre for most brands.';
check('"Approved repair centre" stops the build', has(validate(s, preview).errors, /claims an approval/));
s = base(); s.description = 'We repair most brands of phone.';
check('plain wording passes', validate(s, preview).errors.length === 0);

section('No wording that limits the duty of care (CRA 2015 ss 49, 57)');
s = base(); s.extra.warranty = 'No refunds. We are not responsible for data loss.';
check('"No refunds" / "not responsible" stops the build', has(validate(s, preview).errors, /tries to limit/));
s = base(); s.extra.warranty = 'Back up your phone before you bring it in if you can.';
check('advice to back up passes', validate(s, preview).errors.length === 0);
check('"at your own risk" on a finished page is refused', has(rules.checkFile('index.html', '<p>Repairs are at your own risk</p>', { name: 'X' }), /tries to limit/));

section('No brand logos');
s = base(); s.items = [{ id: 'a', name: 'Screen', photo: 'brand-logo.png', alt: 'Brand mark' }];
check('an item photo named logo stops the build', has(validate(s, preview).errors, /logo/));
s = base(); s.photos = [{ id: 'front', file: 'front.jpg', alt: 'The Apple logo in the window' }];
check('a shop photo whose alt mentions a logo stops the build', has(validate(s, preview).errors, /photos\[0\] looks like a logo/));
s = base(); s.photos = [{ id: 'front', file: 'front.jpg', alt: 'The shop counter' }]; s.extra.visitPhoto = 'front';
check('a plain shop photo on the Visit screen passes', validate(s, preview).errors.length === 0);
s.extra.visitPhoto = 'inside';
check('extra.visitPhoto must name one of the photos', has(validate(s, preview).errors, /visitPhoto/));

section('Facts the owner has not confirmed (core "unconfirmed")');
s = base(); s.unconfirmed = ['opening hours'];
check('preview: an unconfirmed fact is a warning', has(core.validate(s, TRADE, preview).warnings, /not confirmed by the owner yet: opening hours/) && !has(core.validate(s, TRADE, preview).errors, /confirmed/));
check('live: an unconfirmed fact stops the build', has(core.validate(s, TRADE, live).errors, /not confirmed by the owner yet: opening hours/));
s = base(); s.unconfirmed = [];
check('an empty list passes a live check', !has(core.validate(s, TRADE, live).errors, /confirm/));

section('Prices say what they include (reg 6(2))');
s = base(); s.items = [{ id: 'a', name: 'Screen', price: 40 }];
check('live: a price without extra.priceNote stops the build', has(validate(s, live).errors, /priceNote is required/));
s.extra.priceNote = 'Prices include VAT and parts.';
check('live: a price with a note passes', validate(s, live).errors.length === 0);
s = base(); s.items = [{ id: 'a', name: 'Screen' }];
check('no prices ("Ask in store"): no note needed', validate(s, live).errors.length === 0);

section('Visit screen');
s = base(); s.extra.warranty = '';
check('an empty warranty stops the build', has(validate(s, preview).errors, /extra\.warranty/));
s = base(); s.extra.warranty = '3 months on parts and labour.';
check('a warranty sentence passes', validate(s, preview).errors.length === 0);
s = base(); s.extra.repairSteps = 'one step';
check('repairSteps that is not a list stops the build', has(validate(s, preview).errors, /repairSteps/));

section('Optional screens');
s = base(); s.extra.refurbished = { enabled: true, phones: [{ name: 'Phone 12' }] };
check('refurbished phone without a condition stops the build', has(validate(s, preview).errors, /condition is required/));
s.extra.refurbished.phones[0].condition = 'Light scratches on the back';
check('refurbished phone with a condition passes', validate(s, preview).errors.length === 0);
s = base(); s.extra.refurbished = { enabled: false };
check('refurbished switched off needs nothing', validate(s, preview).errors.length === 0);
s = base(); s.extra.weBuy = { enabled: true };
check('"we buy phones" without text stops the build', has(validate(s, preview).errors, /weBuy\.text/));
s.extra.weBuy.text = 'We buy working phones. Bring photo ID.';
check('"we buy phones" with text passes', validate(s, preview).errors.length === 0);

section('Finished pages: words');
const shop = { name: 'Sample Vape & Phone Repairs', reviewUrl: 'https://g.page/r/abc/review', email: 'hello@shop.example' };
const page = (body) => '<!DOCTYPE html><html><head><style>@font-face{src:url(data:font/woff2;base64,AAvapeBBnicotine==)}</style></head><body>' + body + '</body></html>';
check('the name in a heading is allowed', rules.checkFile('index.html', page('<h1>Sample Vape &amp; Phone Repairs</h1>'), shop, 'sample-vape-and-phone').length === 0);
check('the name inside a Google Maps link is allowed', rules.checkFile('index.html', page('<a href="https://www.google.com/maps/dir/?api=1&amp;destination=' + encodeURIComponent('Sample Vape & Phone Repairs, ZZ99 9ZZ') + '">Go</a>'), shop).length === 0);
check('base64 inside an embedded font is ignored', rules.checkFile('index.html', page(''), shop).length === 0);
check('"vapes" in page text is refused', has(rules.checkFile('index.html', page('<p>We sell vapes</p>'), shop), /"vape" appears outside the shop name/));
check('"Vape" in another name is refused', has(rules.checkFile('index.html', page('<p>Vape World</p>'), shop), /appears outside/));
check('"authorised" in page text is refused', has(rules.checkFile('index.html', page('<p>Authorised repairs</p>'), shop), /claims an approval/));

section('Finished pages: links');
const links = (href) => rules.checkFile('index.html', page('<a href="' + href + '">x</a>'), shop);
check('wa.me is allowed', links('https://wa.me/447700900142?text=Hi').length === 0);
check('Google Maps is allowed', links('https://www.google.com/maps/dir/?api=1&amp;destination=x').length === 0);
check('the shop\'s Google review link is allowed', links('https://g.page/r/abc/review').length === 0);
check('tel: is allowed', links('tel:07700900142').length === 0);
check('the shop\'s own email is allowed (reg 6)', links('mailto:hello@shop.example').length === 0);
check('another email is refused', links('mailto:someone@else.example').length === 1);
check('Apple Maps is refused', links('https://maps.apple.com/?daddr=x').length === 1);
check('Google search (not Maps) is refused', links('https://www.google.com/search?q=x').length === 1);
check('another review link is refused', links('https://g.page/r/other/review').length === 1);
check('any other site is refused', links('https://www.facebook.com/shop').length === 1);
check('http: is refused', links('http://wa.me/447700900142').length === 1);
check('privacy.html (this site) is allowed', links('privacy.html').length === 0);
check('an image from photos/ is allowed', rules.checkFile('index.html', page('<img src="photos/wall.webp" alt="A wall of cases">'), shop).length === 0);
check('an image named logo is refused', has(rules.checkFile('index.html', page('<img src="photos/brand-logo.png" alt="x">'), shop), /logo/));

section('Whole builds');
let r = buildShop({ root: T.ROOT, shop: 'sample-shop', preview: true });
check('sample-shop preview builds', r.ok, r.errors);
r = buildShop({ root: T.ROOT, shop: 'sample-shop', preview: false });
check('sample-shop live build fails on the sample data', !r.ok && has(r.errors, /tagged "sample"/) && has(r.errors, /drama number/));
r = buildShop({ root: T.ROOT, shop: 'demo-shop', preview: true });
check('demo-shop preview builds', r.ok, r.errors);
const demo = r.ok ? fs.readFileSync(path.join(r.outDir, 'index.html'), 'utf8') : '';
check('demo-shop says it is a preview with invented details, and is hidden from search engines', /Preview, not live\.<\/b> Invented details/.test(demo) && /noindex/.test(demo));
check('demo-shop has no Apple Maps link', demo && !/maps\.apple\.com/.test(demo));
check('demo-shop shows "Ask in store" for the 2 repairs with no price', (demo.match(/<p class="item-price">Ask in store<\/p>/g) || []).length === 2);
check('demo-shop copies all 7 drawn photos', r.ok && fs.readdirSync(path.join(r.outDir, 'photos')).length === 7);
check('demo-shop has refurbished phones on and "we buy" off', /id="refurbished"/.test(demo) && !/id="we-buy"/.test(demo));
r = buildShop({ root: T.ROOT, shop: 'demo-shop', preview: false });
check('demo-shop live build is refused: sample flag, drama numbers, dummy postcode, .example email', !r.ok && [/tagged "sample"/, /phone is an Ofcom drama number/, /ZZ99/, /email looks like a placeholder/].every((re) => has(r.errors, re)), r.errors);
const tracked = fs.readdirSync(path.join(T.ROOT, 'clients')).filter((id) => ['sample-shop', 'demo-shop'].includes(id));
check('both shops kept in the repo are tagged sample', tracked.length === 2 && tracked.every((id) => T.readShop(id).sample === true));

const tmp = T.make('unit');
const good = T.readShop('demo-shop');
tmp.addShop('unconfirmed', Object.assign({}, good, { unconfirmed: ['opening hours (from Google)'] }), 'demo-shop');
r = buildShop({ root: tmp.root, shop: 'unconfirmed', preview: false });
check('a live build stops until the owner confirms the opening hours', !r.ok && has(r.errors, /not confirmed by the owner yet: opening hours/));
tmp.addShop('says-vapes', Object.assign({}, good, { description: 'Repairs and vapes.' }), 'demo-shop');
r = buildShop({ root: tmp.root, shop: 'says-vapes', preview: true });
check('a shop.json mentioning vapes fails even in preview', !r.ok && has(r.errors, /mentions vapes/));
// A trade word that slips through shop.json checks is caught on the finished page, and nothing is written.
const tj = path.join(tmp.root, 'trade', 'trade.json');
const trade = JSON.parse(fs.readFileSync(tj, 'utf8'));
trade.words.listIntro = 'Nicotine-free zone.';
fs.writeFileSync(tj, JSON.stringify(trade));
tmp.addShop('plain', good, 'demo-shop');
r = buildShop({ root: tmp.root, shop: 'plain', preview: true });
check('banned word in trade wording fails the finished-page check', !r.ok && has(r.errors, /index\.html: "Nicotine"/), r.errors);
check('...and nothing is written', !fs.existsSync(path.join(tmp.root, 'dist', 'preview', 'plain', 'index.html')));

console.log('\nUnit: ' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
