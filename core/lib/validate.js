'use strict';
/* Checks shop.json before anything is built.
   Preview builds stop on broken structure. Live builds also stop on anything
   that looks invented or unfinished: sample flags, placeholder words, example
   domains and the phone numbers Ofcom keeps for drama. */
const fs = require('fs');
const path = require('path');
const HOURS = require('./hours');

// Ofcom "numbers for drama" ranges, as national digits: 8-digit prefix + 3 digits.
// Source: https://www.ofcom.org.uk/phones-and-broadband/phone-numbers/numbers-for-drama
const DRAMA_PREFIXES = ['01134960', '01144960', '01154960', '01164960', '01174960', '01184960', '01214960',
  '01314960', '01414960', '01514960', '01614960', '02079460', '01914980', '02896496', '02920180', '01632960',
  '07700900', '08081570', '09098790', '03069990'];

const PLACEHOLDER = /\b(TODO|TBC|TBD|FIXME|XXX+|lorem|ipsum|placeholder|changeme)\b|^\s*sample\b|\(sample\)|example\.(com|org|net)|\.(example|test|invalid)(\/|$)/i;
const FORBIDDEN_KEYS = /^(cost|costs|costprice|cost_price|buyprice|margin|profit|secret|secrets|password|passcode|apikey|api_key|token|accesstoken|privatenotes|private)$/i;
const SECRET_VALUE = /(sk_(live|test)_[0-9a-z]{8,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|ghp_[0-9A-Za-z]{20,}|xox[baprs]-[0-9A-Za-z-]{10,}|AIza[0-9A-Za-z_-]{30,})/;

function nationalDigits(phone) {
  let d = String(phone || '').replace(/[\s()-]/g, '');
  if (d.startsWith('+44')) d = '0' + d.slice(3);
  else if (d.startsWith('0044')) d = '0' + d.slice(4);
  return d;
}

function isUkPhone(phone) {
  return /^0\d{10}$/.test(nationalDigits(phone));
}

function isDramaNumber(phone) {
  const d = nationalDigits(phone);
  return DRAMA_PREFIXES.some((p) => d.startsWith(p));
}

/* Digits for https://wa.me/<digits>: country code, no plus, no leading zero. */
function waDigits(phone) {
  const d = nationalDigits(phone);
  return '44' + d.slice(1);
}

function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch (e) { return ''; }
}

function walk(value, where, fn) {
  if (Array.isArray(value)) value.forEach((v, i) => walk(v, where + '[' + i + ']', fn));
  else if (value && typeof value === 'object') Object.keys(value).forEach((k) => { fn(k, value[k], where ? where + '.' + k : k, true); walk(value[k], where ? where + '.' + k : k, fn); });
  else fn(null, value, where, false);
}

const REVIEW_HOSTS = ['g.page', 'search.google.com', 'www.google.com'];

function validate(shop, trade, opts) {
  const mode = opts.mode;
  const live = mode === 'live';
  const errors = [];
  const warnings = [];
  const need = (cond, msg) => { if (!cond) errors.push(msg); };
  const liveNeed = (cond, msg) => { if (!cond) (live ? errors : warnings).push(msg); };
  const blocks = trade.blocks || {};
  const isStr = (v) => typeof v === 'string' && v.trim() !== '';

  if (!shop || typeof shop !== 'object') return { errors: ['shop.json is not a JSON object'], warnings };

  // Nothing private may be published.
  walk(shop, '', (key, value, where, isKey) => {
    if (isKey && FORBIDDEN_KEYS.test(key)) errors.push(where + ': "' + key + '" must not be in shop.json. Everything in it is published. Keep costs, notes and keys somewhere else');
    if (!isKey && typeof value === 'string' && SECRET_VALUE.test(value)) errors.push(where + ': looks like a secret key. Remove it; everything in shop.json is published');
  });

  need(isStr(shop.name), 'name is required');
  if (isStr(shop.name) && shop.name.length > 80) errors.push('name is longer than 80 characters');
  need(isStr(shop.description), 'description is required (one or two sentences for search results)');
  if (isStr(shop.description) && shop.description.length > 300) errors.push('description is longer than 300 characters');

  if (shop.url != null) need(/^https:\/\/[^\s]+$/.test(shop.url), 'url must start with https://');
  liveNeed(isStr(shop.url), 'url is required for a live build (the poster QR code and search engines use it)');

  if (blocks.call || shop.phone) {
    need(isStr(shop.phone), 'phone is required when the call block is on');
    if (isStr(shop.phone)) need(isUkPhone(shop.phone), 'phone must be a UK number, like 0161 123 4567 or +44 161 123 4567');
  }
  if (blocks.enquiry || shop.whatsapp) {
    need(isStr(shop.whatsapp), 'whatsapp is required when the enquiry block is on');
    if (isStr(shop.whatsapp)) need(isUkPhone(shop.whatsapp) && nationalDigits(shop.whatsapp).startsWith('07'), 'whatsapp must be a UK mobile number, like 07123 456789');
  }
  if (shop.email != null) need(/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(shop.email), 'email does not look like an email address');
  // Electronic Commerce (EC Directive) Regulations 2002, reg 6(1): name, geographic address, email.
  liveNeed(isStr(shop.email), 'email is required for a live build (Electronic Commerce Regulations 2002, reg 6)');
  const a = shop.address || {};
  liveNeed(isStr(a.line1) && isStr(a.town) && isStr(a.postcode), 'address.line1, address.town and address.postcode are required for a live build (a geographic address, reg 6)');
  if (isStr(a.postcode) && /^ZZ99/i.test(a.postcode.trim())) liveNeed(false, 'address.postcode ZZ99 is a dummy postcode');
  if (isStr(a.postcode)) need(/^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i.test(a.postcode.trim()), 'address.postcode does not look like a UK postcode');
  const legal = shop.legal || {};
  liveNeed(isStr(legal.name), 'legal.name is required for a live build (the business name, reg 6)');
  if (legal.companyNumber != null) {
    need(/^([0-9]{8}|(SC|NI|OC|SO|NC)[0-9]{6})$/i.test(String(legal.companyNumber)), 'legal.companyNumber must be 8 characters, like 01234567 or SC123456');
    need(isStr(legal.registeredOffice), 'legal.registeredOffice is required for a limited company (GOV.UK, company signs and websites)');
    need(['England and Wales', 'Scotland', 'Northern Ireland'].includes(legal.registeredIn), 'legal.registeredIn must be "England and Wales", "Scotland" or "Northern Ireland"');
    need(/\b(limited|ltd|llp|plc)\b\.?$/i.test(String(legal.name || '').trim()), 'legal.name must be the full company name ending in Limited, Ltd, LLP or PLC');
  }

  if (blocks.hours) HOURS.validate(shop.hours, shop.hoursExceptions).forEach((e) => errors.push(e));

  if (shop.reviewUrl != null) need(REVIEW_HOSTS.includes(hostOf(shop.reviewUrl)) && /^https:\/\//.test(shop.reviewUrl), 'reviewUrl must be an https link on ' + REVIEW_HOSTS.join(', '));
  liveNeed(isStr(shop.reviewUrl), 'reviewUrl is required for a live build (the review card QR code points to it)');

  if (shop.privacyChecked != null) need(/^\d{4}-\d{2}-\d{2}$/.test(String(shop.privacyChecked)), 'privacyChecked must be the date you read the privacy page, as YYYY-MM-DD');
  liveNeed(shop.privacyChecked, 'privacyChecked is required for a live build: read the generated privacy page, make sure it is true for this shop, then set "privacyChecked": "YYYY-MM-DD"');

  function photoRules(file, alt, fileWhere, altWhere) {
    need(typeof file === 'string' && /^[a-z0-9_.-]+\.(jpe?g|png|webp)$/i.test(file), fileWhere + ' must be a file name in photos/, like front.jpg');
    need(isStr(alt) && !/\.(jpe?g|png|webp)$/i.test(alt) && alt.length >= 5, altWhere + ' must describe the photo in words (alt text)');
    if (opts.photoDir && /^[a-z0-9_.-]+$/i.test(file || '')) need(fs.existsSync(path.join(opts.photoDir, file)), fileWhere + ': photos/' + file + ' not found');
  }

  // Photos not tied to an item: trade blocks show them by id, and
  // address.photo shows one in the directions block.
  const photoIds = new Set();
  if (shop.photos != null && !Array.isArray(shop.photos)) errors.push('photos must be a list of { "id": "front", "file": "front.jpg", "alt": "..." }');
  (Array.isArray(shop.photos) ? shop.photos : []).forEach((p, i) => {
    const w = 'photos[' + i + ']';
    if (!p || typeof p !== 'object') { errors.push(w + ' must be { "id", "file", "alt" }'); return; }
    need(/^[a-z0-9-]+$/.test(p.id || ''), w + '.id must be lower-case letters, numbers and dashes');
    if (photoIds.has(p.id)) errors.push(w + '.id "' + p.id + '" is used twice');
    photoIds.add(p.id);
    photoRules(p.file, p.alt, w + '.file', w + '.alt');
  });
  if (a.photo != null) need(photoIds.has(a.photo), 'address.photo must be the id of one of the photos in "photos"');

  // Facts the owner has not confirmed yet (for example details taken from a
  // public listing). Each one stops a live build until it is removed.
  if (shop.unconfirmed != null) {
    if (!Array.isArray(shop.unconfirmed) || !shop.unconfirmed.every(isStr)) errors.push('unconfirmed must be a list of what the owner still has to confirm, like "opening hours"');
    else shop.unconfirmed.forEach((u) => liveNeed(false, 'not confirmed by the owner yet: ' + u + ' (remove it from "unconfirmed" once they have)'));
  }

  // Categories and items.
  const cats = Array.isArray(shop.categories) ? shop.categories : [];
  const catIds = new Set();
  cats.forEach((c, i) => {
    need(c && /^[a-z0-9-]+$/.test(c.id || ''), 'categories[' + i + '].id must be lower-case letters, numbers and dashes');
    need(c && isStr(c.label), 'categories[' + i + '].label is required');
    if (c && c.id) catIds.add(c.id);
  });
  const items = Array.isArray(shop.items) ? shop.items : [];
  if (blocks.list) liveNeed(items.length > 0, 'items is empty');
  const ids = new Set();
  items.forEach((it, i) => {
    const w = 'items[' + i + ']';
    need(it && /^[a-z0-9-]+$/.test(it.id || ''), w + '.id must be lower-case letters, numbers and dashes');
    if (it && ids.has(it.id)) errors.push(w + '.id "' + it.id + '" is used twice');
    if (it) ids.add(it.id);
    need(it && isStr(it.name), w + '.name is required');
    if (cats.length) need(it && catIds.has(it.category), w + '.category must be one of: ' + [...catIds].join(', '));
    if (it && it.price != null) need(typeof it.price === 'number' && it.price >= 0 && it.price < 100000, w + '.price must be a number of pounds, like 6.5');
    if (it && it.photo != null) photoRules(it.photo, it.alt, w + '.photo', w + '.alt');
    if (it && it.details != null) need(Array.isArray(it.details) && it.details.every((d) => Array.isArray(d) && d.length === 2), w + '.details must be a list of ["Label", "Value"] pairs');
    if (it && it.sample) liveNeed(false, w + ' is tagged sample');
  });

  // Invented or unfinished values.
  if (shop.sample) liveNeed(false, 'the whole shop is tagged "sample": true');
  walk(shop, '', (key, value, where, isKey) => {
    if (isKey || typeof value !== 'string') return;
    if (PLACEHOLDER.test(value)) liveNeed(false, where + ' looks like a placeholder: "' + value.slice(0, 60) + '"');
  });
  for (const field of ['phone', 'whatsapp']) {
    if (isStr(shop[field]) && isDramaNumber(shop[field])) liveNeed(false, field + ' is an Ofcom drama number, not a real one');
  }

  return { errors, warnings };
}

module.exports = { validate, nationalDigits, isUkPhone, isDramaNumber, waDigits, hostOf, PLACEHOLDER, REVIEW_HOSTS };
