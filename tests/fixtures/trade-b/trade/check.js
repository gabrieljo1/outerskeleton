'use strict';
/* Test fixture: a trade check on the finished pages (trade/check.js).
   Trade B refuses the word "forbidden" anywhere on its pages, and any link
   that isn't WhatsApp, Google Maps, tel: or this site. */
module.exports = function (pages, ctx) {
  const errors = [];
  for (const [name, html] of Object.entries(pages)) {
    if (/forbidden/i.test(html)) errors.push(name + ': uses a word trade B does not allow');
    for (const url of ctx.linksIn(html)) {
      const ok = url.startsWith('#') || url.startsWith('tel:') || /^[a-z0-9_-]+\.html$/i.test(url) ||
        url.startsWith('https://wa.me/') || url.startsWith('https://www.google.com/maps/') || url === 'mailto:' + ctx.shop.email;
      if (!ok) errors.push(name + ': trade B does not allow this link: ' + url);
    }
  }
  return { errors };
};
