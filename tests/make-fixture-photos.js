#!/usr/bin/env node
/* Makes the invented sample photos used by the test fixtures, then plants
   location data (EXIF GPS, XMP) in them so the tests can prove the build strips it.
   Run once: node tests/make-fixture-photos.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const OUT = [
  path.join(__dirname, 'fixtures', 'trade-a', 'clients', 'sample-shop', 'photos'),
  path.join(__dirname, 'fixtures', 'trade-a', 'clients', 'long-name', 'photos'),
  path.join(__dirname, 'fixtures', 'trade-b', 'clients', 'sample-shop', 'photos')
];

/* EXIF APP1 with IFD0 -> GPS IFD holding latitude 53.48 N (made up). */
function exifWithGps() {
  const tiff = Buffer.alloc(8 + 2 + 12 + 4 + 2 + 12 * 2 + 4 + 24);
  tiff.write('MM', 0, 'latin1');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  let o = 8;
  tiff.writeUInt16BE(1, o); o += 2;
  tiff.writeUInt16BE(0x8825, o); tiff.writeUInt16BE(4, o + 2); tiff.writeUInt32BE(1, o + 4); tiff.writeUInt32BE(26, o + 8); o += 12;
  tiff.writeUInt32BE(0, o); o += 4; // next IFD
  // GPS IFD at 26
  tiff.writeUInt16BE(2, o); o += 2;
  tiff.writeUInt16BE(1, o); tiff.writeUInt16BE(2, o + 2); tiff.writeUInt32BE(2, o + 4); tiff.write('N\0', o + 8, 'latin1'); o += 12;
  tiff.writeUInt16BE(2, o); tiff.writeUInt16BE(5, o + 2); tiff.writeUInt32BE(3, o + 4); tiff.writeUInt32BE(56, o + 8); o += 12;
  tiff.writeUInt32BE(0, o); o += 4;
  [[53, 1], [28, 1], [4800, 100]].forEach(([n, d], i) => { tiff.writeUInt32BE(n, 56 + i * 8); tiff.writeUInt32BE(d, 60 + i * 8); });
  return Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
}

function jpegWithExif(jpeg) {
  const body = exifWithGps();
  const seg = Buffer.alloc(4);
  seg.writeUInt16BE(0xffe1, 0);
  seg.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), seg, body, jpeg.subarray(2)]);
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngWithMeta(png) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const xmp = Buffer.from('XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta><exif:GPSLatitude>53,28.8N</exif:GPSLatitude></x:xmpmeta>', 'latin1');
  const exif = exifWithGps().subarray(6);
  const ihdrEnd = 8 + 12 + 13;
  return Buffer.concat([png.subarray(0, ihdrEnd), chunk('eXIf', exif), chunk('iTXt', xmp), png.subarray(ihdrEnd)]);
}

function webpWithExif(webp) {
  const exif = exifWithGps().subarray(6);
  const head = Buffer.alloc(8);
  head.write('EXIF', 0, 'latin1');
  head.writeUInt32LE(exif.length, 4);
  const pad = exif.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0);
  const body = Buffer.concat([webp.subarray(12), head, exif, pad]);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 'latin1');
  riff.writeUInt32LE(body.length + 4, 4);
  riff.write('WEBP', 8, 'latin1');
  return Buffer.concat([riff, body]);
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const draw = (kind, type) => page.evaluate(([kind, type]) => {
    const c = document.createElement('canvas');
    c.width = 640; c.height = 480;
    const x = c.getContext('2d');
    if (kind === 1) { x.fillStyle = '#8a8d91'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#2b5fd9'; x.fillRect(80, 160, 200, 200); x.fillStyle = '#f2c230'; x.fillRect(320, 120, 220, 240); }
    if (kind === 2) { x.fillStyle = '#efe7d4'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#2f8f4e'; [[200, 240, 110], [430, 200, 80], [470, 360, 50]].forEach(([a, b, r]) => { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }); }
    if (kind === 3) { x.fillStyle = '#f08a24'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#c4271b'; for (let i = 0; i < 6; i++) x.fillRect(0, 30 + i * 80, 640, 34); }
    return c.toDataURL(type, 0.82).split(',')[1];
  }, [kind, type]);
  const jpg = jpegWithExif(Buffer.from(await draw(1, 'image/jpeg'), 'base64'));
  const png = pngWithMeta(Buffer.from(await draw(2, 'image/png'), 'base64'));
  const webp = webpWithExif(Buffer.from(await draw(3, 'image/webp'), 'base64'));
  await browser.close();
  for (const dir of OUT) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'sample-one.jpg'), jpg);
    fs.writeFileSync(path.join(dir, 'sample-two.png'), png);
    fs.writeFileSync(path.join(dir, 'sample-three.webp'), webp);
  }
  console.log('Sample photos written with planted GPS data:', jpg.length, png.length, webp.length, 'bytes');
})();
