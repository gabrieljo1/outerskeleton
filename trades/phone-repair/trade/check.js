'use strict';
/* Phone repair checks on the finished pages (core runs this before anything
   is written): no vape wording outside the shop name, no approval claims,
   no wording that limits the duty of care, links only to WhatsApp, Google
   Maps, the Google review page, tel: and the shop's own email, and no logos.
   Rules and sources: RULES.md. */
const rules = require('./rules');

module.exports = function (pages, ctx) {
  const errors = [];
  for (const [name, html] of Object.entries(pages)) errors.push(...rules.checkFile(name, html, ctx.shop, ctx.shopId));
  for (const f of ctx.photoNames) errors.push(...rules.checkFile('photo name', f, ctx.shop, ctx.shopId));
  return { errors, warnings: [] };
};
