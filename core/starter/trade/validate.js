'use strict';
/* Trade rules from RULES.md that the build can enforce. Return errors (stop
   every build) and warnings (stop only a live build when you add them with
   ctx.mode === 'live' ? errors : warnings). Leave empty if there are none. */
module.exports = function (shop, ctx) {
  const errors = [];
  const warnings = [];
  return { errors, warnings };
};
