# Phone repair

Websites for phone, tablet and laptop repair shops, built on the shared `core/`. Trade code lives in `trade/`. [The Mended Otter](https://gabrieljo1.github.io/outerskeleton/) is the demo shop.

> **Before any shop goes live:** turn on two-step login (2SV, or a passkey) for the domain registrar, Cloudflare and the email account that controls them. NCSC: https://www.ncsc.gov.uk/collection/top-tips-for-staying-secure-online

## The screens

1. **Repairs** (opens first): the repairs list, filtered by device (Phone, Tablet, Laptop). A repair with no price shows "Ask in store". Tap one for details and a WhatsApp button that asks for its price.
2. **Get a quote**: device, model, fault, then WhatsApp opens with the message written. Nothing is sent until the customer presses send.
3. **Visit**: how a repair works, the warranty, a photo of the shop, opening hours ("open now"), the address, Google Maps directions and a call button.
4. **For sale** (refurbished phones) and **We buy** (we buy phones): off unless switched on in shop.json.

Rules this trade follows, and which ones the build checks, are in `RULES.md`.

## The two shops here

- `clients/demo-shop`: The Mended Otter, the public demo. Everything is invented. Its photos are drawn by `make-demo-photos.js`.
- `clients/sample-shop`: the plain starting point to copy.

## Add a shop

Real shops don't belong in this public repo: `.gitignore` keeps any other folder in `clients/` out of git. Keep them in a private repo of your own.

1. Copy `clients/sample-shop` to `clients/<shop>` (lower case and dashes, like `corner-phones`).
2. Fill in `clients/<shop>/shop.json` (fields below). Delete `"sample": true` and every "Sample" value.
3. Put photos in `clients/<shop>/photos/`: JPEG, PNG or WebP, under 400 KB, not stored sideways, and no logos. Don't put "vape" in a file name.
4. Preview:

```powershell
node trades/phone-repair/build.js <shop> --preview
```

   Open `dist/preview/<shop>/index.html`. The warnings list what a live build still needs.
5. Live, once every warning is fixed:

```powershell
node trades/phone-repair/build.js <shop>
```

## shop.json fields

Core fields (`name`, `description`, `url`, `phone`, `whatsapp`, `email`, `address`, `legal`, `hours`, `hoursExceptions`, `reviewUrl`, `privacyChecked`, `privacyRetention`) are described in [docs/shop-json.md](../../docs/shop-json.md). This trade uses them like this:

```json
{
  "name": "Corner Phones",
  "tagline": "Phone, tablet and laptop repairs",
  "description": "Phone, tablet and laptop repairs on Sample Street, Sampletown. Get a quote on WhatsApp or call in.",
  "url": "https://corner-phones.example/",
  "phone": "0161 496 0000",
  "whatsapp": "07700 900000",
  "email": "hello@corner-phones.example",
  "address": { "line1": "12 Sample Street", "town": "Sampletown", "postcode": "ZZ99 9ZZ", "directionsNote": "Opposite the bus stop." },
  "legal": { "name": "Corner Phones" },
  "hours": { "mon": [["09:00", "18:00"]], "tue": [], "...": "every day, [] for closed" },
  "reviewUrl": "https://g.page/r/YOUR-ID/review",
  "photos": [{ "id": "inside", "file": "inside.jpg", "alt": "The counter, with cases on the wall behind it." }],
  "unconfirmed": [],
  "privacyChecked": "2026-12-20",
  "categories": [
    { "id": "phone", "label": "Phone" },
    { "id": "tablet", "label": "Tablet" },
    { "id": "laptop", "label": "Laptop" }
  ],
  "items": [
    { "id": "phone-screen", "name": "Phone screen repair", "category": "phone", "summary": "Cracked glass or a screen that does not respond." },
    { "id": "phone-battery", "name": "Phone battery replacement", "category": "phone", "price": 45, "priceFrom": true, "summary": "Most models." }
  ],
  "extra": {
    "priceNote": "Prices include VAT and parts.",
    "warranty": "3 months on the part we fit.",
    "repairSteps": ["...", "..."],
    "visitPhoto": "inside",
    "refurbished": { "enabled": false },
    "weBuy": { "enabled": false }
  }
}
```

| Field | Notes |
|---|---|
| `categories` | The device filter and the first question of the quote form. Labels are singular ("Phone"). Drop Laptop if the shop doesn't do laptops. |
| `items` | One per repair. Leave `price` out and it shows "Ask in store". `priceFrom: true` shows "from". Use words, not logos, for brands. |
| `extra.priceNote` | Required for a live build as soon as any price is shown: say whether prices include VAT and parts. |
| `extra.warranty` | One sentence, only if the shop really gives one. Left out, the site says "Ask in store about the warranty". A line saying legal rights are not affected is added automatically. |
| `extra.repairSteps` | The shop's own steps for how a repair works. Left out, the trade's three default steps show. Either way the owner must agree they're true. |
| `photos` | Shop photos not tied to a repair (core), each with an id and alt text that describes it. Metadata is stripped. |
| `extra.visitPhoto` | The id of the photo to show on the Visit screen. |
| `unconfirmed` | Facts the owner hasn't confirmed yet (core). Each shows as a warning in preview and **stops a live build**. Remove each one as the owner confirms it. |
| `extra.refurbished` | `{ "enabled": true, "intro": "...", "phones": [{ "name": "iPhone 12, 128GB", "storage": "128GB", "condition": "Light scratches on the back", "price": 199, "warranty": "6 months." }] }`. Condition is required. No price shows "Ask in store". In the shop, every phone on sale needs a price label (RULES.md). |
| `extra.weBuy` | `{ "enabled": true, "text": "What the shop buys and what to bring." }`. Check the licensing question in RULES.md first. |

Never put costs, margins, notes, passwords or keys in shop.json. Everything in it is published.

## Put it live (Cloudflare Pages)

1. `node build.js <shop>` must succeed with no warnings.
2. Cloudflare dashboard: Workers & Pages, Create, Pages, upload assets. Upload the **contents** of `dist/<shop>/`. `_headers` must be at the top level of what you upload.
3. Connect the domain, then check the live site's response headers include `Content-Security-Policy`.
4. Print `dist/<shop>-print/poster.html` (A4) and `review-card.html` (A6) from the browser: Print, Save as PDF, "Background graphics" on, margins none. Scan both QR codes with a phone before printing many.

## Tests

`npm test` in the repo root runs these with everything else. `tests/unit.js` checks every trade rule (a passing and a failing case each) and whole builds. `tests/e2e.js` drives Chromium at 390x844 and 1440x900, with JavaScript on and off, blocks every request that leaves the machine, and checks the print pages and their QR codes.

## Competitor research

`research/` holds this trade's questions and features for the tools in the repo's `research/` folder. Results go in `research/<area>/`, which git ignores because they name real businesses.

## Look

A cool workbench grey, ink-black type and one signal yellow. Archivo, slightly condensed (88%) at weight 700, normal case, 12px corners, hairline rules, a stacked header and a rows list. It uses the Archivo font bundled with core, so no font was downloaded.
