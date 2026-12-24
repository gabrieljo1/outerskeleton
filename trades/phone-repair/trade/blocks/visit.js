'use strict';
/* Visit: how a repair works, the warranty and a photo of the shop
   (extra.visitPhoto, the id of one of shop.json "photos"). Core's hours and
   directions blocks follow it on the page, without tabs of their own. */
module.exports = {
  render({ shop, words: w, esc, photo }) {
    const x = shop.extra || {};
    const steps = Array.isArray(x.repairSteps) && x.repairSteps.length ? x.repairSteps : (w.repairSteps || []);
    const warranty = x.warranty
      ? '<p>' + esc(x.warranty) + '</p><p class="rights">' + esc(w.rightsLine) + '</p>'
      : '<p>' + esc(w.warrantyAsk) + '</p>';
    const pic = x.visitPhoto ? photo(x.visitPhoto) : '';
    return '<h2 id="visit-h" tabindex="-1">' + esc(w.visitHeading) + '</h2>' +
      '<div class="visit-grid"><div class="visit-text">' +
      '<h3>' + esc(w.howHeading) + '</h3><ol class="repair-steps">' + steps.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
      '<h3>' + esc(w.warrantyHeading) + '</h3>' + warranty + '</div>' +
      (pic ? '<div class="visit-photo">' + pic + '<p class="photo-caption">' + esc(w.shopPhotoHeading) + '</p></div>' : '') + '</div>';
  }
};
