'use strict';
/* Optional, off by default: refurbished phones for sale.
   Switch on with "extra": { "refurbished": { "enabled": true, "phones": [...] } }. */
const R = require('../../../../core/lib/render');

module.exports = {
  render({ shop, words: w, esc, money }) {
    const r = (shop.extra && shop.extra.refurbished) || {};
    if (!r.enabled) return '';
    const phones = (r.phones || []).map((p) => {
      const facts = [[w.storage, p.storage], [w.condition, p.condition]].filter((f) => f[1]);
      return '<li class="phone">' +
        '<div class="phone-main"><h3 class="phone-name">' + esc(p.name) + '</h3>' +
        (facts.length ? '<dl class="facts">' + facts.map((f) => '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>').join('') + '</dl>' : '') +
        (p.warranty ? '<p class="phone-warranty">' + esc(p.warranty) + ' ' + esc(w.rightsLine) + '</p>' : '') +
        (p.sample ? '<span class="tag-sample">' + esc(w.sample) + '</span>' : '') + '</div>' +
        '<p class="item-price">' + (typeof p.price === 'number' ? esc(money(p.price)) : esc(w.priceAsk)) + '</p></li>';
    }).join('');
    return '<h2 id="refurbished-h" tabindex="-1">' + esc(w.refurbishedHeading) + '</h2>' +
      (r.intro ? '<p class="intro">' + esc(r.intro) + '</p>' : '') +
      '<ul class="phones">' + phones + '</ul>' +
      (shop.whatsapp ? '<div class="row"><a class="btn btn-accent" href="' + esc(R.waLink(shop, w.refurbishedAskMessage)) + '">' + R.ICONS.chat + '<span>' + esc(w.refurbishedAsk) + '</span></a></div>' : '');
  }
};
