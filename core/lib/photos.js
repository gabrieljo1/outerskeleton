'use strict';
/* Removes metadata (EXIF, including GPS location, XMP, IPTC, comments) from
   JPEG, PNG and WebP photos without re-encoding them. No packages needed.
   Photos that rely on an EXIF rotation flag are refused, because removing the
   flag would show them sideways: rotate and re-save them first. */

const MAX_BYTES = 400 * 1024;

function exifOrientation(app1) {
  // app1: buffer starting at 'Exif\0\0'
  if (app1.length < 14 || app1.toString('latin1', 0, 6) !== 'Exif\0\0') return 1;
  const t = app1.subarray(6);
  const le = t.toString('latin1', 0, 2) === 'II';
  const u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
  const u32 = (o) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  try {
    const ifd = u32(4);
    const count = u16(ifd);
    for (let i = 0; i < count; i++) {
      const e = ifd + 2 + i * 12;
      if (u16(e) === 0x0112) return u16(e + 8);
    }
  } catch (err) {
    return 1;
  }
  return 1;
}

function stripJpeg(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('not a JPEG');
  const parts = [buf.subarray(0, 2)];
  let i = 2;
  let orientation = 1;
  while (i < buf.length) {
    if (buf[i] !== 0xff) throw new Error('JPEG structure not recognised at byte ' + i);
    const marker = buf[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker === 0xda) { parts.push(buf.subarray(i)); break; } // start of scan: copy the rest as is
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { parts.push(buf.subarray(i, i + 2)); i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    const seg = buf.subarray(i, i + 2 + len);
    const body = seg.subarray(4);
    let keep = true;
    if (marker === 0xe1) { orientation = Math.max(orientation, exifOrientation(body)); keep = false; } // EXIF, XMP
    else if (marker === 0xe2) keep = body.toString('latin1', 0, 12) === 'ICC_PROFILE\0'; // keep colour profile only
    else if (marker >= 0xe3 && marker <= 0xef) keep = false; // APP3-15, incl. IPTC/Photoshop
    else if (marker === 0xfe) keep = false; // comment
    if (keep) parts.push(seg);
    i += 2 + len;
  }
  return { data: Buffer.concat(parts), orientation };
}

function stripPng(buf) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!buf.subarray(0, 8).equals(sig)) throw new Error('not a PNG');
  const drop = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
  const parts = [sig];
  let i = 8;
  while (i < buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString('latin1', i + 4, i + 8);
    const end = i + 12 + len;
    if (!drop.has(type)) parts.push(buf.subarray(i, end));
    i = end;
    if (type === 'IEND') break;
  }
  return { data: Buffer.concat(parts), orientation: 1 };
}

function stripWebp(buf) {
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') throw new Error('not a WebP');
  const parts = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const type = buf.toString('latin1', i, i + 4);
    const len = buf.readUInt32LE(i + 4);
    const end = i + 8 + len + (len % 2);
    let chunk = Buffer.from(buf.subarray(i, end));
    if (type === 'VP8X') chunk[8] &= ~(0x08 | 0x04); // clear the EXIF and XMP flags
    if (type !== 'EXIF' && type !== 'XMP ') parts.push(chunk);
    i = end;
  }
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(12);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(body.length + 4, 4);
  head.write('WEBP', 8, 'latin1');
  return { data: Buffer.concat([head, body]), orientation: 1 };
}

function kind(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpeg';
  if (buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG') return 'png';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/* Returns { data, ext } or throws an Error with a plain-English message. */
function clean(buf, name) {
  const k = kind(buf);
  if (!k) throw new Error(name + ': use a JPEG, PNG or WebP photo');
  const out = k === 'jpeg' ? stripJpeg(buf) : k === 'png' ? stripPng(buf) : stripWebp(buf);
  if (out.orientation > 1) throw new Error(name + ': this photo is stored sideways and relies on a rotation flag. Rotate it in a photo editor, save it, and add it again');
  if (out.data.length > MAX_BYTES) throw new Error(name + ': ' + Math.round(out.data.length / 1024) + ' KB is too big. Resize it to about 1200 px wide so it is under ' + MAX_BYTES / 1024 + ' KB');
  return { data: out.data, ext: k === 'jpeg' ? 'jpg' : k };
}

/* True if the buffer still holds location or other metadata markers. */
function hasMetadata(buf) {
  const s = buf.toString('latin1');
  return /Exif\0\0|<x:xmpmeta|eXIf|Photoshop 3\.0/.test(s) || (kind(buf) === 'webp' && /EXIF|XMP /.test(s.slice(12, 4096)));
}

module.exports = { clean, hasMetadata, stripJpeg, stripPng, stripWebp, MAX_BYTES };
