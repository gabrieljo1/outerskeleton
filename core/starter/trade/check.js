'use strict';
/* Trade checks on the finished pages, after rendering and before anything is
   written. pages: { 'index.html', 'privacy.html', 'poster.html',
   'review-card.html' } as HTML text, with embedded fonts cut down to "data:".
   ctx: { shop, shopId, mode, preview, photoNames, linksIn(html) -> [urls] }.
   Use it for rules shop.json checks can't see: words in the trade's own
   wording, or a tighter list of allowed links. Return errors (stop every
   build) and warnings. Delete this file if the trade has none. */
module.exports = function (pages, ctx) {
  const errors = [];
  const warnings = [];
  return { errors, warnings };
};
