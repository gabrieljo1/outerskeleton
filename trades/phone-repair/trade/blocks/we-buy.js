'use strict';
/* Optional, off by default: "we buy phones".
   Switch on with "extra": { "weBuy": { "enabled": true, "text": "..." } }. */
const R = require('../../../../core/lib/render');

module.exports = {
  render({ shop, words: w, esc }) {
    const b = (shop.extra && shop.extra.weBuy) || {};
    if (!b.enabled) return '';
    return '<h2 id="we-buy-h" tabindex="-1">' + esc(w.weBuyHeading) + '</h2>' +
      '<p>' + esc(b.text) + '</p>' +
      (shop.whatsapp ? '<div class="row"><a class="btn btn-accent" href="' + esc(R.waLink(shop, w.weBuyAskMessage)) + '">' + R.ICONS.chat + '<span>' + esc(w.weBuyAsk) + '</span></a></div>' : '');
  }
};
