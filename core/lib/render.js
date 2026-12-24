'use strict';
/* Builds the markup for each block. Everything here is generic: the words a
   trade wants come from trade.json "words", shop facts from shop.json, and
   every value goes through esc() before it reaches the page. */
const { esc, jsonForScript } = require('./escape');
const HOURS = require('./hours');
const { waDigits } = require('./validate');

const DEFAULT_WORDS = {
  pageTitle: '{name}, {town}',
  skip: 'Skip to content',
  tabList: 'Prices',
  tabEnquiry: 'Ask',
  tabHours: 'Hours',
  tabDirections: 'Find us',
  listHeading: 'Prices',
  listIntro: '',
  filterLabel: 'Show',
  filterAll: 'All',
  priceFrom: 'from',
  priceAsk: 'Ask for a price',
  emptyFilter: 'Nothing in this group right now.',
  askAbout: 'Ask about this on WhatsApp',
  askAboutMessage: 'Hello, I would like to ask about {item}.',
  enquiryHeading: 'Ask us',
  enquiryIntro: 'Answer a few questions and the WhatsApp message gets written for you. Nothing is sent until you press send in WhatsApp.',
  enquiryNoJs: 'Type your message, then press the button. WhatsApp opens with your message ready to send.',
  enquiryNoJsLabel: 'Your message',
  enquiryGreeting: 'Hello',
  enquiryReview: 'Check your message',
  enquiryReviewHint: 'This is what WhatsApp will open with. You can still change it there.',
  openWhatsApp: 'Open WhatsApp',
  copyMessage: 'Copy message',
  copied: 'Message copied.',
  copyFailed: 'Copying did not work. Press and hold the message to copy it.',
  next: 'Next',
  back: 'Back',
  stepOf: 'Step {n} of {total}',
  required: 'Please answer this to carry on.',
  hoursHeading: 'Opening hours',
  hoursChanges: 'Changes to our usual hours',
  today: 'Today',
  directionsHeading: 'Find us',
  googleMaps: 'Directions in Google Maps',
  appleMaps: 'Directions in Apple Maps',
  callButton: 'Call',
  callLabel: 'Call {phone}',
  whatsappButton: 'WhatsApp',
  close: 'Close',
  privacyLink: 'Privacy',
  sample: 'Sample',
  previewStrip: 'Preview, not live.',
  previewStripMore: 'Invented details for checking the design. Not for customers.',
  posterCta: 'Scan for prices, opening hours and directions',
  reviewHeading: 'Thanks for coming in',
  reviewText: 'If you have a minute, tell other people what you thought. Every honest review helps, good or bad.',
  reviewCta: 'Scan to leave a review'
};

function words(trade) {
  return Object.assign({}, DEFAULT_WORDS, trade.words || {});
}

function fill(text, vars) {
  return String(text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}

function money(n) {
  const whole = Math.round(n * 100) % 100 === 0;
  return '£' + (whole ? String(Math.round(n)) : n.toFixed(2));
}

const icon = (body) => '<svg class="icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
const ICONS = {
  list: icon('<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>'),
  enquiry: icon('<path d="M4 5h16v11H9l-5 4z"/>'),
  hours: icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  directions: icon('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  call: icon('<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>'),
  chat: icon('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8"/>'),
  close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  extra: icon('<rect x="4" y="4" width="16" height="16"/><path d="M8 9h8M8 13h8M8 17h5"/>')
};

function waLink(shop, text) {
  return 'https://wa.me/' + waDigits(shop.whatsapp) + (text ? '?text=' + encodeURIComponent(text) : '');
}

function telHref(phone) {
  return 'tel:' + String(phone).replace(/[^\d+]/g, '');
}

function mapQuery(shop) {
  const a = shop.address || {};
  return [shop.name, a.line1, a.line2, a.town, a.postcode].filter(Boolean).join(', ');
}

/* ---------- Blocks ---------- */

function previewStrip(w) {
  return '<div class="preview-strip" role="note"><p><b>' + esc(w.previewStrip) + '</b> ' + esc(w.previewStripMore) + '</p></div>';
}

function header(shop, trade, w, on) {
  const actions = [];
  if (on.call && shop.phone) actions.push('<a class="btn btn-brand" href="' + esc(telHref(shop.phone)) + '" aria-label="' + esc(fill(w.callLabel, { phone: shop.phone })) + '">' + ICONS.call + '<span>' + esc(w.callButton) + '</span></a>');
  if (on.enquiry && shop.whatsapp) actions.push('<a class="btn btn-accent" href="' + esc(waLink(shop)) + '">' + ICONS.chat + '<span>' + esc(w.whatsappButton) + '</span></a>');
  return '<header class="masthead"><div class="wrap mast-inner">' +
    '<div class="mast-text"><h1 class="shop-name' + (shop.name.length > 40 ? ' is-very-long' : shop.name.length > 22 ? ' is-long' : '') + '">' + esc(shop.name) + '</h1>' +
    (shop.tagline ? '<p class="tagline">' + esc(shop.tagline) + '</p>' : '') +
    (on.hours ? '<p class="mast-status js-only" data-open-status></p>' : '') + '</div>' +
    (actions.length ? '<div class="mast-actions">' + actions.join('') + '</div>' : '') +
    '</div></header>';
}

function tabs(list) {
  if (list.length < 2) return '';
  return '<nav class="tabs" aria-label="Sections"><ul>' + list.map((t) =>
    '<li><a href="#' + esc(t.id) + '" data-tab="' + esc(t.id) + '">' + (ICONS[t.icon] || ICONS.extra) + '<span>' + esc(t.label) + '</span></a></li>'
  ).join('') + '</ul></nav>';
}

function priceText(item, w) {
  if (typeof item.price !== 'number') return esc(w.priceAsk);
  return (item.priceFrom ? '<span class="price-from">' + esc(w.priceFrom) + '</span> ' : '') + esc(money(item.price)) + (item.unit ? ' <span class="price-unit">' + esc(item.unit) + '</span>' : '');
}

function itemMore(item, shop, w, on) {
  const rows = (item.details || []).map((d) => '<div><dt>' + esc(d[0]) + '</dt><dd>' + esc(d[1]) + '</dd></div>').join('');
  const ask = on.enquiry && shop.whatsapp
    ? '<a class="btn btn-accent ask-link" href="' + esc(waLink(shop, fill(w.askAboutMessage, { item: item.name }))) + '">' + ICONS.chat + '<span>' + esc(w.askAbout) + '</span></a>'
    : '';
  return '<div class="item-more">' + (item.description ? '<p class="item-long">' + esc(item.description) + '</p>' : '') +
    (rows ? '<dl class="facts">' + rows + '</dl>' : '') + ask + '</div>';
}

function list(shop, trade, w, on, photoMap) {
  const cats = shop.categories || [];
  const items = shop.items || [];
  const filters = cats.length > 1
    ? '<div class="filters js-only" role="group" aria-label="' + esc(w.filterLabel) + '">' +
      '<button type="button" class="chip" data-filter="all" aria-pressed="true">' + esc(w.filterAll) + '</button>' +
      cats.map((c) => '<button type="button" class="chip" data-filter="' + esc(c.id) + '" aria-pressed="false">' + esc(c.label) + '</button>').join('') +
      '</div><p class="vh" aria-live="polite" data-filter-status></p>'
    : '';
  const groups = (cats.length ? cats : [{ id: '', label: '' }]).map((c) => {
    const inGroup = items.filter((it) => !c.id || it.category === c.id);
    if (!inGroup.length) return '';
    return '<section class="item-group" data-group="' + esc(c.id) + '"' + (c.label ? ' aria-labelledby="g-' + esc(c.id) + '"' : '') + '>' +
      (c.label ? '<h3 class="group-name" id="g-' + esc(c.id) + '">' + esc(c.label) + '</h3>' : '') +
      '<ul class="items">' + inGroup.map((it) => {
        const photo = it.photo && photoMap[it.photo]
          ? '<figure class="item-photo"><img src="' + esc(photoMap[it.photo]) + '" alt="' + esc(it.alt) + '" loading="lazy" decoding="async"></figure>'
          : '';
        return '<li class="item' + (photo ? ' has-photo' : '') + '" id="item-' + esc(it.id) + '" data-category="' + esc(it.category || '') + '">' +
          photo +
          '<div class="item-main"><h4 class="item-name"><a class="item-link" href="#item-' + esc(it.id) + '" aria-haspopup="dialog">' + esc(it.name) + '</a></h4>' +
          (it.summary ? '<p class="item-summary">' + esc(it.summary) + '</p>' : '') +
          (it.sample ? '<span class="tag-sample">' + esc(w.sample) + '</span>' : '') + '</div>' +
          '<p class="item-price">' + priceText(it, w) + '</p>' +
          itemMore(it, shop, w, on) +
          '</li>';
      }).join('') + '</ul></section>';
  }).join('');
  return '<h2 id="list-h" tabindex="-1">' + esc(w.listHeading) + '</h2>' +
    (w.listIntro ? '<p class="intro">' + esc(w.listIntro) + '</p>' : '') + filters +
    groups + '<p class="filter-empty" hidden>' + esc(w.emptyFilter) + '</p>';
}

function optionsFor(step, shop) {
  if (step.options === 'categories') return (shop.categories || []).map((c) => c.label);
  if (step.options === 'items') return (shop.items || []).map((i) => i.name);
  return Array.isArray(step.options) ? step.options : [];
}

function enquiry(shop, trade, w) {
  const steps = (trade.enquiry && trade.enquiry.steps) || [];
  const fields = steps.map((s, i) => {
    const id = 'q-' + s.id;
    const req = s.required ? ' data-required="true"' : '';
    let inner = '';
    if (s.type === 'choice') {
      inner = '<div class="tiles">' + optionsFor(s, shop).map((o) =>
        '<label class="tile"><input type="radio" name="' + esc(id) + '" value="' + esc(o) + '"><span>' + esc(o) + '</span></label>').join('') + '</div>';
    } else if (s.type === 'textarea') {
      inner = '<label class="vh" for="' + esc(id) + '">' + esc(s.legend) + '</label><textarea id="' + esc(id) + '" name="' + esc(id) + '" rows="4" maxlength="600"' + (s.placeholder ? ' placeholder="' + esc(s.placeholder) + '"' : '') + '></textarea>';
    } else {
      inner = '<label class="vh" for="' + esc(id) + '">' + esc(s.legend) + '</label><input id="' + esc(id) + '" name="' + esc(id) + '" type="text" maxlength="120" autocomplete="' + esc(s.autocomplete || 'off') + '"' + (s.placeholder ? ' placeholder="' + esc(s.placeholder) + '"' : '') + '>';
    }
    return '<fieldset class="step" data-step="' + i + '" data-id="' + esc(s.id) + '" data-line="' + esc(s.line || '{value}') + '"' + req + ' aria-describedby="' + esc(id) + '-err">' +
      '<legend tabindex="-1">' + esc(s.legend) + (s.required ? '' : ' <span class="optional">(optional)</span>') + '</legend>' +
      (s.hint ? '<p class="hint">' + esc(s.hint) + '</p>' : '') + inner +
      '<p class="field-error" id="' + esc(id) + '-err" hidden></p></fieldset>';
  }).join('');
  return '<h2 id="enquiry-h" tabindex="-1">' + esc(w.enquiryHeading) + '</h2>' +
    '<p class="intro js-only">' + esc(w.enquiryIntro) + '</p>' +
    // Without JavaScript: one box, sent straight to WhatsApp's click-to-chat link.
    '<form class="nojs-only nojs-enquiry" action="https://wa.me/' + esc(waDigits(shop.whatsapp)) + '" method="get">' +
    '<p>' + esc(w.enquiryNoJs) + '</p><label for="q-text">' + esc(w.enquiryNoJsLabel) + '</label>' +
    '<textarea id="q-text" name="text" rows="5" maxlength="1000"></textarea>' +
    '<button type="submit" class="btn btn-accent">' + ICONS.chat + '<span>' + esc(w.openWhatsApp) + '</span></button></form>' +
    // With JavaScript: the stepped form. It never submits; it writes the message.
    '<form class="enquiry js-only" data-greeting="' + esc(w.enquiryGreeting) + '" data-required-text="' + esc(w.required) + '" data-copied="' + esc(w.copied) + '" data-copy-failed="' + esc(w.copyFailed) + '" novalidate>' +
    '<div class="steps"><p class="step-count" aria-live="polite" data-step-count data-template="' + esc(w.stepOf) + '"></p>' + fields +
    '<div class="step review" data-review hidden><h3 tabindex="-1">' + esc(w.enquiryReview) + '</h3><p class="hint">' + esc(w.enquiryReviewHint) + '</p>' +
    '<p class="message" data-message></p>' +
    '<div class="row"><a class="btn btn-accent" data-open-wa href="https://wa.me/' + esc(waDigits(shop.whatsapp)) + '">' + ICONS.chat + '<span>' + esc(w.openWhatsApp) + '</span></a>' +
    '<button type="button" class="btn" data-copy>' + esc(w.copyMessage) + '</button></div></div>' +
    '<div class="step-nav"><button type="button" class="btn" data-back>' + esc(w.back) + '</button>' +
    '<button type="button" class="btn btn-brand" data-next>' + esc(w.next) + '</button></div></div>' +
    '</form>';
}

function hours(shop, trade, w, buildDate) {
  const rows = HOURS.rows(shop.hours).map((r) => '<tr data-day="' + r.key + '"><th scope="row">' + esc(r.day) + '<span class="today-tag" hidden> ' + esc(w.today) + '</span></th><td>' + esc(r.text) + '</td></tr>').join('');
  const ex = HOURS.exceptionRows(shop.hoursExceptions, buildDate);
  return '<h2 id="hours-h" tabindex="-1">' + esc(w.hoursHeading) + '</h2>' +
    '<p class="open-status js-only" data-open-status aria-live="polite"></p>' +
    '<table class="hours"><caption class="vh">' + esc(w.hoursHeading) + '</caption><tbody>' + rows + '</tbody></table>' +
    (ex.length ? '<h3>' + esc(w.hoursChanges) + '</h3><ul class="exceptions">' + ex.map((e) =>
      '<li data-date="' + esc(e.date) + '"><b>' + esc(e.day) + (e.note ? ' (' + esc(e.note) + ')' : '') + '</b> ' + esc(e.text) + '</li>').join('') + '</ul>' : '');
}

/* A photo from shop.json "photos", as a figure. p = { src, alt }. */
function photo(p) {
  if (!p) return '';
  return '<figure class="shop-photo"><img src="' + esc(p.src) + '" alt="' + esc(p.alt) + '" loading="lazy" decoding="async"></figure>';
}

/* opts.mapLinks: ["google", "apple"] (trade.json "mapLinks"); opts.photo: { src, alt } for address.photo. */
function directions(shop, trade, w, on, opts) {
  const o = opts || {};
  const maps = o.mapLinks || ['google', 'apple'];
  const a = shop.address || {};
  const q = encodeURIComponent(mapQuery(shop));
  const lines = [shop.name, a.line1, a.line2, a.town, a.postcode].filter(Boolean);
  const first = maps[0];
  const mapBtn = (which) => which === 'google'
    ? '<a class="btn' + (first === 'google' ? ' btn-brand' : '') + '" href="https://www.google.com/maps/dir/?api=1&amp;destination=' + esc(q) + '">' + ICONS.directions + '<span>' + esc(w.googleMaps) + '</span></a>'
    : '<a class="btn' + (first === 'apple' ? ' btn-brand' : '') + '" href="https://maps.apple.com/?daddr=' + esc(q) + '">' + ICONS.directions + '<span>' + esc(w.appleMaps) + '</span></a>';
  return '<h2 id="directions-h" tabindex="-1">' + esc(w.directionsHeading) + '</h2>' +
    photo(o.photo) +
    (a.line1 ? '<address class="address">' + lines.map(esc).join('<br>') + '</address>' : '') +
    (a.directionsNote ? '<p>' + esc(a.directionsNote) + '</p>' : '') +
    '<div class="row">' +
    (a.line1 ? maps.map(mapBtn).join('') : '') +
    (on.call && shop.phone ? '<a class="btn" href="' + esc(telHref(shop.phone)) + '">' + ICONS.call + '<span>' + esc(fill(w.callLabel, { phone: shop.phone })) + '</span></a>' : '') +
    '</div>';
}

function footer(shop, w) {
  const l = shop.legal || {};
  const a = shop.address || {};
  const company = l.companyNumber
    ? '<p>' + esc(l.name) + ' is a company registered in ' + esc(l.registeredIn) + ', number ' + esc(l.companyNumber) + '. Registered office: ' + esc(l.registeredOffice) + '.</p>'
    : (l.name && l.name !== shop.name ? '<p>' + esc(shop.name) + ' is run by ' + esc(l.name) + '.</p>' : '');
  return '<footer class="foot"><div class="wrap foot-inner">' +
    '<p class="foot-name">' + esc(shop.name) + '</p>' +
    (a.line1 ? '<p>' + [a.line1, a.line2, a.town, a.postcode].filter(Boolean).map(esc).join(', ') + '</p>' : '') +
    (shop.email ? '<p><a href="mailto:' + esc(shop.email) + '">' + esc(shop.email) + '</a></p>' : '') +
    company + (l.vatNumber ? '<p>VAT number ' + esc(l.vatNumber) + '</p>' : '') +
    '<p><a href="privacy.html">' + esc(w.privacyLink) + '</a></p>' +
    '</div></footer>';
}

function sheet(w) {
  return '<dialog class="sheet" aria-labelledby="sheet-title"><div class="sheet-grab"><span class="handle" aria-hidden="true"></span>' +
    '<button type="button" class="sheet-close" aria-label="' + esc(w.close) + '">' + ICONS.close + '</button></div>' +
    '<div class="sheet-body"><h2 id="sheet-title" tabindex="-1"></h2><p class="sheet-price"></p><div class="sheet-more"></div></div></dialog>' +
    '<div class="toast" role="status" aria-live="polite" hidden><p class="toast-text"></p></div>';
}

function dataScript(shop) {
  return '<script type="application/json" id="shop-data">' + jsonForScript({ hours: shop.hours || null, exceptions: shop.hoursExceptions || [] }) + '</script>';
}

module.exports = { DEFAULT_WORDS, words, fill, money, ICONS, waLink, telHref, previewStrip, header, tabs, list, enquiry, hours, directions, photo, footer, sheet, dataScript };
