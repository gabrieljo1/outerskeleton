'use strict';
/* One line under the price list saying what prices include (reg 6(2)).
   Shows only when extra.priceNote is set. */
module.exports = {
  render({ shop, esc }) {
    const note = shop.extra && shop.extra.priceNote;
    if (!note) return '';
    return '<h2 id="price-note-h" class="vh">About our prices</h2><p class="price-note">' + esc(note) + '</p>';
  }
};
