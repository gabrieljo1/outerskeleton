# OuterSkeleton

Builds small, secure websites for small shops. Each shop is one JSON file and a folder of photos, and the build refuses to publish anything invented, unfinished or unsafe.

**[See the demo shop](https://gabrieljo1.github.io/outerskeleton/)** (and its [window poster](https://gabrieljo1.github.io/outerskeleton/print/poster.html)). The Mended Otter is invented: its prices, address, phone number and drawings are all made up.

![The demo shop at 1440 px: shop name, call and WhatsApp buttons, and a price list with device filters](docs/demo-1440.png)

| Price list (390 px) | Repair details | Quote form | A4 poster |
|---|---|---|---|
| ![Phone view of the repairs list](docs/demo-390.png) | ![A sheet with the price and details of a screen repair](docs/demo-390-detail.png) | ![Step 1 of the quote form](docs/demo-390-quote.png) | ![Printable poster with a QR code](docs/demo-poster.png) |

## The problem

A local repair shop or takeaway needs one page that shows prices, opening hours and how to get in touch. Website builders add trackers, cookie banners and monthly fees, and hand-made pages tend to go live with placeholder text, no business address, or a photo that gives away where it was taken.

OuterSkeleton puts the shared work in one tested core. A trade (phone repair, say) adds its own look, wording and legal rules. A shop only adds its facts.

## How it works

```mermaid
flowchart LR
  shop["shop.json + photos<br/>one shop's facts"] --> validate
  trade["trade/<br/>look, words, rules, extra blocks"] --> validate
  validate["Validate<br/>core and trade rules"] --> render["Render<br/>escape every value"]
  render --> guard["Guard the finished HTML<br/>links, scripts, secrets, CSP hashes"]
  guard --> site["Site<br/>index, privacy, _headers"]
  guard --> print["Print<br/>A4 poster, A6 review card"]
  validate -- "any problem" --> stop["Stops and lists<br/>what to fix"]
  guard -- "any problem" --> stop
```

- `core/` turns a shop and a trade into static files. It has no runtime dependencies and contains no trade wording (a test checks this).
- `trades/phone-repair/` is the worked example: theme, words, four extra blocks, and rules taken from UK law pages ([RULES.md](trades/phone-repair/RULES.md)).
- `research/` measures rival shops' websites before a trade is designed, and reports what they do better. It obeys robots.txt, and no build depends on it.
- `knowledge/` holds the security, design, and honesty and law checklists, with sources.

The finished page works without JavaScript. The quote form never sends anything itself: it writes a WhatsApp message for the customer to send.

## What the build refuses to ship

A preview (`--preview`) shows these as warnings, adds a "Preview, not live" strip and hides the page from search engines. A live build stops and lists each one.

| A live build stops on | Why |
|---|---|
| Anything tagged `"sample": true` | Invented data must not reach customers |
| Placeholder words (TODO, TBC, lorem), `.example` domains, the ZZ99 postcode, Ofcom drama phone numbers | Unfinished pages |
| No business name, address or email | Electronic Commerce Regulations 2002, reg 6 |
| Facts listed as `unconfirmed` | The owner hasn't checked them yet |
| No `privacyChecked` date | Someone must read the generated privacy page first |
| No site address or review link | The QR codes would point nowhere |

Every build, preview included, stops on these:

| Every build stops on | Why |
|---|---|
| Cost prices, margins, passwords or key-shaped text in shop.json | Everything in it is published |
| Outside scripts, images, fonts, iframes, or links off the approved list | Nothing is loaded from another site |
| Theme colours that fail WCAG 2.2 contrast | Readable text |
| Photos without alt text, over 400 KB, or stored sideways | Accessible, light pages |
| Trade rules, such as "authorised repairer" claims or "no refunds" in phone repair | See each trade's RULES.md |

The demo is a preview build for this reason: its data is invented, so a live build refuses it.

## Security model

- **Content Security Policy** with `default-src 'none'` and a sha256 hash for each inline script and style. There is no `unsafe-inline`. The build works out the hashes, and the browser tests fail on any violation.
- **Escaping:** every value from shop.json is escaped, and the finished HTML is scanned again for event handlers, outside resources and secrets.
- **Headers:** each site gets a `_headers` file for Cloudflare Pages with the CSP, `nosniff`, `X-Frame-Options: DENY`, a referrer policy, COOP, a Permissions-Policy and HSTS.
- **Photos** lose their metadata, GPS position included. The test photos carry planted GPS data to prove it.
- **No tracking:** no cookies, analytics or requests to other sites, so no cookie banner.

GitHub Pages can't send custom headers, so on the hosted demo the CSP comes from the page's meta tag and the other headers are missing.

## Tests

`npm test` runs 779 checks in six suites, side by side (last run on 24 December 2026, Windows 11, Node 26):

| Suite | Checks | Covers |
|---|---|---|
| `tests/unit.js` | 150 | Core libraries, the validator and whole builds |
| `tests/e2e.js` | 227 | Two invented trades in the browser, plus print |
| `tests/research-unit.js` | 83 | Research tools, with the judging service mocked |
| `tests/research-e2e.js` | 40 | Research tools against invented rival sites on 127.0.0.1 |
| `trades/phone-repair/tests/unit.js` | 64 | Every trade rule, one passing and one failing case each |
| `trades/phone-repair/tests/e2e.js` | 215 | The demo shop and three variations in the browser, plus print |

The browser suites use Chromium through Playwright, at 390x844 and 1440x900, with JavaScript on and off. They block every request that leaves the machine, decode the printed QR codes, and check touch targets, keyboard use and page sizes.

## Tech stack

Node.js with no runtime packages, and plain HTML, CSS and JavaScript in the browser. The tests use Playwright and jsQR. The QR encoder and photo metadata stripper are written here. The font is Archivo (SIL Open Font Licence, bundled).

## Set up and run

You need Node 22 or later. Building needs no install. There is no `.env`: nothing here needs a key.

```sh
git clone https://github.com/gabrieljo1/outerskeleton
cd outerskeleton
npm run demo
```

Open `trades/phone-repair/dist/preview/demo-shop/index.html`. To see a live build refuse the invented data:

```sh
node trades/phone-repair/build.js demo-shop
```

To run the linter and the tests:

```sh
npm ci
npx playwright install chromium
npm run lint
npm test
```

- Add a shop: [trades/phone-repair/README.md](trades/phone-repair/README.md) and [docs/shop-json.md](docs/shop-json.md)
- Add a trade: [BUILD-A-SKELETON.md](BUILD-A-SKELETON.md)

## Limitations

- No real shop is live on this yet. Uploading to Cloudflare Pages follows their documentation but hasn't been tried.
- There is one trade so far. The two others in `tests/fixtures` are invented, to check that the core stays generic.
- UK only: phone numbers, postcodes, opening hours and legal checks assume it. The law notes are not legal advice.
- No bookings, payments, accounts or stored customer data, on purpose.
- Photos aren't resized. A photo that is too big stops the build with a message.
- The tests run in Chromium only, not Safari or Firefox.
- The research tools can send rival pages to a third-party judging service if you set your own key. By default they don't: the questions go to a file, to be answered by a person or an AI assistant, at no cost.

## Roadmap

- A second real trade, to test how much of `trade/` can be shared
- Safari and Firefox in the browser tests
- A first real shop

## Licence

MIT, see [LICENSE](LICENSE). The Archivo font has its own licence in [core/fonts/OFL.txt](core/fonts/OFL.txt). Built with help from Claude Code.
