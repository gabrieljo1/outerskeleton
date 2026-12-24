# shop.json

One file holds everything about a shop: `trades/<trade>/clients/<shop>/shop.json`, next to a `photos/` folder. `trades/phone-repair/clients/demo-shop/shop.json` is a full example. Fields that only one trade uses go under `extra` and are described in that trade's README.

| Field | Needed | Notes |
|---|---|---|
| `name`, `description` | always | Description: one or two sentences for search results (under 300 characters). |
| `tagline` | no | Line under the name. |
| `url` | live | `https://...`. Used for the poster QR and the canonical link. |
| `phone` | if `call` is on | UK number. |
| `whatsapp` | if `enquiry` is on | UK mobile (07...). |
| `email` | live | Required by the E-Commerce Regulations 2002, reg 6. |
| `address.line1`, `line2`, `town`, `postcode`, `directionsNote`, `photo` | live (not line2, directionsNote or photo) | A geographic address, reg 6. `photo` is the id of a shop photo to show in the directions block. |
| `legal.name` | live | The business name. For a company also `companyNumber`, `registeredIn`, `registeredOffice`, and optionally `vatNumber`. |
| `hours`, `hoursExceptions` | if `hours` is on | `"fri": [["17:00", "02:00"]]` runs past midnight. `[]` means closed. Exceptions: `{ "date": "2026-12-25", "closed": true, "note": "Christmas Day" }`. |
| `reviewUrl` | live | Google review link (`g.page`, `search.google.com` or `www.google.com`). |
| `categories` | no | `[{ "id": "mains", "label": "Mains" }]`. Drives the filters. |
| `items` | if `list` is on | `id`, `name`, `category`, `price` (pounds; leave it out for "Ask for a price"), `priceFrom`, `unit`, `summary`, `description`, `details` (`[["Label", "Value"]]`), `photo` and `alt`. |
| `photos` | no | Photos not tied to an item: `[{ "id": "front", "file": "front.jpg", "alt": "The shop front from across the road" }]`. Cleaned like item photos. Shown by `address.photo` or by trade blocks with `photo(id)`. |
| `unconfirmed` | no | Facts the owner hasn't confirmed yet, like `["opening hours (from Google)"]`. Warnings in preview; a live build stops until the list is empty. |
| `privacyChecked` | live | The date (YYYY-MM-DD) someone read the generated privacy page and confirmed it is true. |
| `privacyRetention` | no | One sentence on how long messages are kept. |
| `extra` | per trade | Trade-only fields, checked by `trade/validate.js`. |
| `sample` | no | `true` marks invented data. A live build refuses it. |

Never put costs, margins, notes, passwords or keys in shop.json. The build refuses them, because everything in it is published.
