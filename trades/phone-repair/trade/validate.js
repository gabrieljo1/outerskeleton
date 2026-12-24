'use strict';
/* Phone repair rules from RULES.md that the build can check on shop.json.
   errors stop every build; warnings stop only a live build. */
const { BANNED_WORDS, CLAIM_WORDS, LIABILITY_WORDS, walkStrings } = require('./rules');

const isStr = (v) => typeof v === 'string' && v.trim() !== '';

module.exports = function (shop, ctx) {
  const live = ctx.mode === 'live';
  const errors = [];
  const warnings = [];
  const liveNeed = (cond, msg) => { if (!cond) (live ? errors : warnings).push(msg); };
  const x = shop.extra || {};

  // No vape wording anywhere except the shop's own name.
  walkStrings(shop, '', (value, where) => {
    if (where === 'name') return;
    if (BANNED_WORDS.test(value)) errors.push(where + ': mentions vapes ("' + value.slice(0, 50) + '"). Only the shop name may');
  });
  // No "authorised repairer" or other approval claims, the name included.
  walkStrings(shop, '', (value, where) => {
    if (CLAIM_WORDS.test(value)) errors.push(where + ': "' + CLAIM_WORDS.exec(value)[0] + '" claims an approval. Remove it (no "authorised repairer" wording)');
  });
  // No wording that tries to limit the duty of reasonable care and skill.
  walkStrings(shop, '', (value, where) => {
    if (LIABILITY_WORDS.test(value)) errors.push(where + ': "' + LIABILITY_WORDS.exec(value)[0] + '" tries to limit the legal duty (Consumer Rights Act 2015 ss 49, 57). Remove it');
  });
  // No brand logos.
  (shop.items || []).forEach((it, i) => {
    if (it && /logo/i.test((it.photo || '') + ' ' + (it.alt || ''))) errors.push('items[' + i + '].photo looks like a logo. No brand logos');
  });
  (Array.isArray(shop.photos) ? shop.photos : []).forEach((p, i) => {
    if (p && /logo/i.test((p.file || '') + ' ' + (p.alt || ''))) errors.push('photos[' + i + '] looks like a logo. No brand logos');
  });
  // Facts the owner hasn't confirmed go in core's "unconfirmed" list.

  // Prices must say what they include (E-Commerce Regulations 2002, reg 6(2)).
  const refurb = x.refurbished || {};
  const phones = Array.isArray(refurb.phones) ? refurb.phones : [];
  const hasPrices = (shop.items || []).some((it) => it && typeof it.price === 'number') ||
    (refurb.enabled && phones.some((p) => p && typeof p.price === 'number'));
  if (x.priceNote != null && !isStr(x.priceNote)) errors.push('extra.priceNote must be a sentence, like "Prices include VAT and parts."');
  if (hasPrices) liveNeed(isStr(x.priceNote), 'extra.priceNote is required once any price is shown: say whether prices include VAT and parts (E-Commerce Regulations 2002, reg 6(2))');

  // Visit screen.
  if (x.warranty != null && !isStr(x.warranty)) errors.push('extra.warranty must be a sentence, like "3 months on parts and labour." Leave it out to show "Ask in store"');
  if (x.repairSteps != null && !(Array.isArray(x.repairSteps) && x.repairSteps.length && x.repairSteps.every(isStr))) errors.push('extra.repairSteps must be a list of sentences');
  if (x.visitPhoto != null && !(Array.isArray(shop.photos) && shop.photos.some((p) => p && p.id === x.visitPhoto))) {
    errors.push('extra.visitPhoto must be the id of one of the photos in "photos"');
  }

  // Optional screens, off unless switched on.
  if (refurb.enabled) {
    if (!phones.length) errors.push('extra.refurbished.phones is empty. Add phones or set "enabled": false');
    phones.forEach((p, i) => {
      const w = 'extra.refurbished.phones[' + i + ']';
      if (!p || !isStr(p.name)) errors.push(w + '.name is required');
      if (!p || !isStr(p.condition)) errors.push(w + '.condition is required: describe it honestly, like "Small scratch on the back"');
      if (p && p.price != null && !(typeof p.price === 'number' && p.price >= 0 && p.price < 100000)) errors.push(w + '.price must be a number of pounds');
      if (p && p.sample) liveNeed(false, w + ' is tagged sample');
    });
  }
  const weBuy = x.weBuy || {};
  if (weBuy.enabled) {
    if (!isStr(weBuy.text)) errors.push('extra.weBuy.text is required when "we buy phones" is on: say what the shop buys and what to bring');
  }

  return { errors, warnings };
};
