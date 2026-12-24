'use strict';
/* A throwaway copy of this trade in tests/out/<name>, laid out like the repo
   (core/ and trades/phone-repair/), plus test shops written on the fly. Keeps
   test shops out of clients/. unit.js and e2e.js run at the same time, so
   each asks for its own copy. */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

function make(name) {
  const top = path.join(__dirname, 'out', name);
  const root = path.join(top, 'trades', 'phone-repair');
  fs.rmSync(top, { recursive: true, force: true });
  fs.mkdirSync(path.join(root, 'clients'), { recursive: true });
  fs.cpSync(path.join(ROOT, '..', '..', 'core'), path.join(top, 'core'), { recursive: true });
  fs.cpSync(path.join(ROOT, 'trade'), path.join(root, 'trade'), { recursive: true });

  /* Adds clients/<id>, with the photos of the repo shop it was based on. */
  function addShop(id, shop, photosFrom) {
    const dir = path.join(root, 'clients', id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'shop.json'), JSON.stringify(shop, null, 2));
    if (photosFrom) fs.cpSync(path.join(ROOT, 'clients', photosFrom, 'photos'), path.join(dir, 'photos'), { recursive: true });
  }
  return { root, addShop };
}

function readShop(id) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'clients', id, 'shop.json'), 'utf8'));
}

module.exports = { ROOT, make, readShop };
