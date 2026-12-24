'use strict';
/* WCAG 2.2 contrast ratio. Source: WCAG 2.2, definitions of "relative
   luminance" and "contrast ratio"; thresholds from SC 1.4.3 (4.5:1 text)
   and SC 1.4.11 (3:1 for UI parts such as focus rings and borders). */

function parseHex(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) throw new Error('Not a hex colour: ' + hex);
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function luminance(hex) {
  const [r, g, b] = parseHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/* The colour pairs every theme must pass. [foreground, background, minimum] */
const PAIRS = [
  ['text', 'bg', 4.5],
  ['muted', 'bg', 4.5],
  ['text', 'surface', 4.5],
  ['muted', 'surface', 4.5],
  ['onBrand', 'brand', 4.5],
  ['onAccent', 'accent', 4.5],
  ['link', 'bg', 4.5],
  ['link', 'surface', 4.5],
  ['focus', 'bg', 3],
  ['focus', 'surface', 3],
  ['rule', 'bg', 3]
];

function checkTheme(colors) {
  const results = [];
  for (const [fg, bg, min] of PAIRS) {
    if (!(fg in colors) || !(bg in colors)) {
      results.push({ fg, bg, min, ratio: 0, ok: false, error: 'missing colour ' + (!(fg in colors) ? fg : bg) });
      continue;
    }
    const r = ratio(colors[fg], colors[bg]);
    results.push({ fg, bg, min, ratio: r, ok: r >= min });
  }
  return results;
}

module.exports = { parseHex, luminance, ratio, checkTheme, PAIRS };
