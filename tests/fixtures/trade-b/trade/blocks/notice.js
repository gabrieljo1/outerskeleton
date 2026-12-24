'use strict';
/* Test fixture: a trade-only block. Shows shop.extra.notice, and the shop
   photo with id "notice" if there is one (core's photo() helper). */
module.exports = {
  validate(shop, ctx) {
    const ok = shop.extra && typeof shop.extra.notice === 'string' && shop.extra.notice.trim();
    return ok ? {} : { errors: ['extra.notice is required (trade B rule)'] };
  },
  render({ shop, esc, photo }) {
    return '<h2 id="notice-h" tabindex="-1">Notice</h2>' + photo('notice') + '<div class="notice-box"><p>' + esc(shop.extra.notice) + '</p></div>';
  }
};
