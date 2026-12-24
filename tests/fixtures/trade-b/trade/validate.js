'use strict';
/* Test fixture: a trade rule, the kind RULES.md asks for. Every item needs a details list. */
module.exports = function (shop) {
  const errors = [];
  (shop.items || []).forEach((it, i) => { if (!Array.isArray(it.details) || !it.details.length) errors.push('items[' + i + '].details is required (trade B rule)'); });
  return { errors };
};
