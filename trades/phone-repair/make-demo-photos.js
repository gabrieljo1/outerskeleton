#!/usr/bin/env node
/* Draws the demo shop's "photos": flat illustrations of an invented shop, so
   the public demo needs no real photo of anyone's shop, stock or customers.
   Writes clients/demo-shop/photos/*.webp. Only needed if a drawing changes.
   Run: node trades/phone-repair/make-demo-photos.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const OUT = path.join(__dirname, 'clients', 'demo-shop', 'photos');
const FONT = path.join(__dirname, '..', '..', 'core', 'fonts', 'archivo-latin-var.woff2');
const W = 1200;
const H = 900;

const INK = '#101418';
const YELLOW = '#FFD000';
const GREY = '#C9CFD6';
const PALE = '#EEF0F2';
const SLATE = '#4A5361';
const BLUE = '#8FB8D9';
const GREEN = '#7FA88B';
const CORAL = '#E2836B';

const rect = (x, y, w, h, fill, r = 0, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${more}/>`;
const circle = (x, y, r, fill, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`;
const line = (d, colour, width) => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const range = (n) => Array.from({ length: n }, (_, i) => i);

/* A workbench mat with a measuring grid, used behind the close-ups. */
function bench(colour) {
  return rect(0, 0, W, H, colour) + rect(70, 70, W - 140, H - 140, INK, 28, 'opacity="0.09"') +
    range(12).map((i) => rect(70 + i * 91, 70, 2, H - 140, INK, 0, 'opacity="0.1"')).join('') +
    range(9).map((i) => rect(70, 70 + i * 91, W - 140, 2, INK, 0, 'opacity="0.1"')).join('');
}

function screwdriver(x, y, turn, handle) {
  return `<g transform="translate(${x} ${y}) rotate(${turn})">` + rect(-7, -230, 14, 240, '#8B95A1', 4) +
    rect(-28, 0, 56, 190, handle, 22) + rect(-28, 40, 56, 10, INK, 0, 'opacity="0.25"') + rect(-28, 70, 56, 10, INK, 0, 'opacity="0.25"') + '</g>';
}

function phone(x, y, w, h, turn, inside) {
  return `<g transform="translate(${x} ${y}) rotate(${turn})">` + rect(-w / 2, -h / 2, w, h, INK, 44) +
    rect(-w / 2 + 16, -h / 2 + 16, w - 32, h - 32, SLATE, 30) + inside + '</g>';
}

const crack = (s) => `<g transform="scale(${s})">` + line('M-90 -190 L-20 -60 L-130 30 M-20 -60 L70 -150 M-20 -60 L60 40 L10 190 M60 40 L130 70 M-20 -60 L-120 -90', '#F7F9FA', 7) + '</g>';

const SCENES = {
  'phone-screen': bench(YELLOW) + phone(560, 450, 330, 660, -10, crack(1.05)) + screwdriver(960, 480, 24, CORAL),

  'phone-battery': bench(BLUE) + phone(500, 450, 330, 660, 6,
    rect(-125, -285, 110, 130, '#2E3640', 14) + circle(-70, -220, 34, INK) + circle(-70, -220, 16, BLUE) +
    rect(10, -285, 115, 60, GREEN, 8) + rect(-110, -120, 220, 340, PALE, 16) + rect(-110, -120, 220, 56, YELLOW, 16) +
    line('M10 -20 L-34 62 L6 62 L-10 134 L40 44 L0 44 Z', INK, 9)) +
    rect(810, 250, 200, 320, PALE, 16, 'transform="rotate(12 910 410)"') + rect(810, 250, 200, 52, YELLOW, 16, 'transform="rotate(12 910 410)"'),

  'phone-charging': bench(GREEN) + phone(600, 250, 420, 760, 0, rect(-62, 338, 124, 30, YELLOW, 15)) +
    rect(565, 690, 70, 60, GREY, 8) + rect(535, 740, 130, 130, PALE, 24) + line('M600 868 L600 900', PALE, 34),

  'tablet-screen': bench(CORAL) + `<g transform="translate(570 450) rotate(-5)">` + rect(-400, -285, 800, 570, INK, 44) +
    rect(-360, -245, 720, 490, SLATE, 16) + crack(1.2) + '</g>' + screwdriver(1070, 470, 14, YELLOW),

  'laptop-keyboard': bench(GREY) + rect(200, 110, 800, 400, INK, 26) + rect(232, 142, 736, 336, BLUE, 10) +
    `<path d="M150 520 H1050 L1110 800 Q1112 824 1086 824 H114 Q88 824 90 800 Z" fill="${SLATE}"/>` +
    range(4).map((r) => range(11).map((k) => (r === 1 && k === 6 ? '' : rect(196 + k * 74 - r * 6, 546 + r * 52, 64 + r * 0.6, 42, INK, 8))).join('')).join('') +
    rect(196 + 6 * 74 - 6, 598, 64, 42, YELLOW, 8) + rect(470, 764, 260, 44, '#667180', 10),

  inside: rect(0, 0, W, H, PALE) + rect(0, 640, W, 260, '#D9B98C') + rect(0, 620, W, 34, '#B98F5A') +
    // Pegboard of tools
    rect(70, 80, 440, 400, '#D7DCE1', 14) + range(11).map((i) => range(10).map((j) => circle(100 + i * 38, 110 + j * 38, 4, '#AEB6BF')).join('')).join('') +
    screwdriver(150, 300, 0, CORAL) + screwdriver(240, 300, 0, YELLOW) + screwdriver(330, 300, 0, GREEN) +
    line('M430 170 L430 300 M410 300 L402 440 M450 300 L458 440', SLATE, 18) +
    // Shelves of phone cases
    [150, 300, 450].map((y, r) => rect(600, y + 92, 530, 14, '#B98F5A', 4) +
      range(7).map((i) => rect(616 + i * 74, y - 18, 54, 110, [YELLOW, BLUE, INK, CORAL, GREEN, GREY, SLATE][(i + r * 2) % 7], 12) + circle(632 + i * 74, y, 7, PALE)).join('')).join('') +
    // Lamp and the phone being mended
    line('M210 640 L300 520 L430 560', INK, 14) + `<path d="M400 530 L500 560 L440 640 Z" fill="${YELLOW}"/>` + rect(150, 630, 130, 20, INK, 8) +
    rect(430, 690, 300, 130, GREEN, 14) + `<g transform="translate(580 752) rotate(90) scale(.32)">` + rect(-165, -330, 330, 660, INK, 44) + rect(-149, -314, 298, 628, SLATE, 30) + crack(1) + '</g>' +
    rect(860, 700, 210, 100, INK, 14) + rect(880, 718, 120, 34, GREEN, 6) + range(3).map((i) => circle(894 + i * 34, 776, 10, YELLOW)).join(''),

  front: rect(0, 0, W, H, '#C77B5C') + range(18).map((r) => rect(0, r * 50, W, 4, '#B06A4D')).join('') + rect(0, 780, W, 120, '#B8BEC5') + rect(0, 780, W, 10, '#9AA3AC') +
    rect(110, 150, 980, 640, INK) + rect(110, 130, 980, 130, YELLOW) +
    `<text x="600" y="222" font-family="Archivo" font-weight="800" font-size="82" text-anchor="middle" fill="${INK}">The Mended Otter</text>` +
    range(10).map((i) => `<path d="M${110 + i * 98} 260 h98 v62 a49 40 0 0 1 -98 0 Z" fill="${i % 2 ? PALE : SLATE}"/>`).join('') +
    rect(160, 390, 560, 330, BLUE, 6) + rect(160, 640, 560, 80, '#D9B98C') +
    [230, 350, 470, 590].map((x, i) => rect(x, 500, 74, 142, INK, 12) + rect(x + 8, 508, 58, 126, [YELLOW, PALE, CORAL, GREEN][i], 6)).join('') +
    rect(790, 380, 240, 410, SLATE, 6) + rect(820, 410, 180, 230, BLUE, 4) + circle(1000, 690, 12, YELLOW) + rect(850, 470, 120, 60, PALE, 8) +
    `<text x="910" y="512" font-family="Archivo" font-weight="700" font-size="34" text-anchor="middle" fill="${INK}">Open</text>`
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const font = fs.readFileSync(FONT).toString('base64');
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, body] of Object.entries(SCENES)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><style>@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${font});font-weight:100 900}</style>${body}</svg>`;
    const data = await page.evaluate(async ([svg, w, h]) => {
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      await img.decode();
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(img, 0, 0);
      return c.toDataURL('image/webp', 0.85).split(',')[1];
    }, [svg, W, H]);
    const file = Buffer.from(data, 'base64');
    fs.writeFileSync(path.join(OUT, name + '.webp'), file);
    console.log(name + '.webp ' + Math.round(file.length / 1024) + ' KB');
  }
  await browser.close();
})();
