'use strict';
/* Turns trade/theme.json into CSS: colour variables, bundled @font-face rules
   and type settings. Fails if contrast is too low, if a font has no licence
   file next to it, or if the trade CSS uses the patterns this project bans. */
const fs = require('fs');
const path = require('path');
const contrast = require('./contrast');

const COLOR_KEYS = ['bg', 'surface', 'text', 'muted', 'brand', 'onBrand', 'accent', 'onAccent', 'link', 'focus', 'rule'];
const CSS_NAME = { onBrand: 'on-brand', onAccent: 'on-accent' };
const LAYOUTS = { header: ['band', 'stack'], list: ['rows', 'cards'] };

/* Patterns banned in any CSS a trade adds (knowledge/design.md):
   gradients (the "purple gradient" look), glass effects and the Inter font. */
const BANNED_CSS = [
  [/-gradient\s*\(/i, 'gradients'],
  [/backdrop-filter/i, 'glass effects (backdrop-filter)'],
  [/font-family[^;]*\binter\b/i, 'the Inter font'],
  [/@import|url\(\s*(?!['"]?data:)/i,'external CSS or font files (inline them as data: URLs)']
];

function lintCss(css, where) {
  const errors = [];
  for (const [re, what] of BANNED_CSS) if (re.test(css)) errors.push(where + ' uses ' + what + ', which this project does not allow');
  return errors;
}

function fontFile(ref, coreDir, tradeDir) {
  if (ref.startsWith('core:')) return path.join(coreDir, 'fonts', ref.slice(5));
  return path.join(tradeDir, ref);
}

function load(themePath, coreDir, tradeDir) {
  const errors = [];
  const theme = JSON.parse(fs.readFileSync(themePath, 'utf8'));
  const colors = theme.colors || {};
  for (const k of COLOR_KEYS) {
    if (!(k in colors)) errors.push('theme.colors.' + k + ' is missing');
    else { try { contrast.parseHex(colors[k]); } catch (e) { errors.push('theme.colors.' + k + ': ' + e.message); } }
  }
  const checks = errors.length ? [] : contrast.checkTheme(colors);
  checks.filter((c) => !c.ok).forEach((c) => errors.push('contrast ' + c.fg + ' on ' + c.bg + ' is ' + c.ratio.toFixed(2) + ':1, needs ' + c.min + ':1 (WCAG 2.2 SC ' + (c.min === 3 ? '1.4.11' : '1.4.3') + ')'));

  const fonts = Array.isArray(theme.fonts) ? theme.fonts : [];
  if (!fonts.length) errors.push('theme.fonts needs at least one bundled font');
  let faces = '';
  for (const f of fonts) {
    if (/\binter\b/i.test(f.family || '')) { errors.push('theme.fonts: Inter is not allowed (knowledge/design.md)'); continue; }
    const file = fontFile(String(f.file || ''), coreDir, tradeDir);
    if (!/\.woff2$/i.test(file) || !fs.existsSync(file)) { errors.push('theme.fonts: ' + f.file + ' not found (must be a .woff2 file)'); continue; }
    const licence = path.join(path.dirname(file), f.licence || 'OFL.txt');
    if (!fs.existsSync(licence)) errors.push('theme.fonts: no licence file next to ' + f.file + ' (expected ' + path.basename(licence) + ')');
    const b64 = fs.readFileSync(file).toString('base64');
    faces += '@font-face{font-family:"' + String(f.family).replace(/"/g, '') + '";font-style:' + (f.style || 'normal') +
      ';font-weight:' + (f.weight || '400') + (f.stretch ? ';font-stretch:' + f.stretch : '') +
      ';font-display:swap;src:url(data:font/woff2;base64,' + b64 + ') format("woff2");}\n';
  }

  const layout = Object.assign({ header: 'band', list: 'rows' }, theme.layout || {});
  for (const k of Object.keys(LAYOUTS)) if (!LAYOUTS[k].includes(layout[k])) errors.push('theme.layout.' + k + ' must be one of ' + LAYOUTS[k].join(', '));

  const t = Object.assign({
    display: '"Archivo", "Arial Narrow", Arial, sans-serif',
    body: '"Archivo", Arial, sans-serif',
    displayWeight: '800', displayStretch: '100%', displayCase: 'none', displayTracking: '0',
    bodySize: '17px', bodyWeight: '400', radius: '0px', ruleWidth: '2px'
  }, theme.type || {}, theme.shape || {});
  if (/\binter\b/i.test(t.display + t.body)) errors.push('theme.type: Inter is not allowed');

  let vars = ':root{';
  for (const k of COLOR_KEYS) vars += '--' + (CSS_NAME[k] || k) + ':' + colors[k] + ';';
  vars += '--font-display:' + t.display + ';--font-body:' + t.body + ';--display-weight:' + t.displayWeight +
    ';--display-stretch:' + t.displayStretch + ';--display-case:' + t.displayCase + ';--display-tracking:' + t.displayTracking +
    ';--body-size:' + t.bodySize + ';--body-weight:' + t.bodyWeight + ';--radius:' + t.radius + ';--rule-w:' + t.ruleWidth +
    ';color-scheme:' + (contrast.luminance(colors.bg || '#ffffff') < 0.2 ? 'dark' : 'light') + ';}\n';

  const tradeCssPath = path.join(tradeDir, 'theme.css');
  const tradeCss = fs.existsSync(tradeCssPath) ? fs.readFileSync(tradeCssPath, 'utf8') : '';
  errors.push(...lintCss(tradeCss, 'trade/theme.css'));

  return { errors, css: faces + vars, tradeCss, layout, colors, checks, themeColor: colors.brand };
}

module.exports = { load, lintCss, COLOR_KEYS };
