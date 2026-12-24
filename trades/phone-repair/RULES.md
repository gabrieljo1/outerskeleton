# Phone repair: rules

Not legal advice. Official pages were read on 2026-12-08 (reg 43 on 2026-12-24). **Build** means `trade/validate.js` or the finished-page check in `trade/check.js` stops the build. **Person** means someone has to check it. The general rules (business details, privacy, fake reviews, security) are in `knowledge/` and core enforces them.

## What the site must not say or show

| Rule | Source | Checked by |
|---|---|---|
| Nothing about vapes: "vape", "e-liquid" or "nicotine" anywhere except the shop's own name (shop.json, trade wording, every finished page, photo file names) | Many repair shops also sell vapes, and businesses may not advertise e-cigarettes on websites: [Tobacco and Related Products Regulations 2016 reg 43](https://www.legislation.gov.uk/uksi/2016/507/regulation/43). Banning the words outright is this project's stricter reading | **Build** (shop.json before building, then every finished file) |
| No claim of being approved, authorised or endorsed by a brand or any other body ("authorised repairer", "approved repair centre", "certified technician") | Own rule; [DMCC Act 2024 Sch 20 para 4](https://www.legislation.gov.uk/ukpga/2024/13/schedule/20) (false approval claims are always unfair) | **Build** |
| No trust marks or quality marks the shop hasn't been given | [DMCC Act 2024 Sch 20 para 3](https://www.legislation.gov.uk/ukpga/2024/13/schedule/20) | **Build** for images: only the shop's own photos, nothing named "logo". **Person:** look at every photo |
| No brand logos. Brand and model names in words are fine where they say what gets repaired ("iPhone 13 screen") | Own rule; [Trade Marks Act 1994 s11(2)](https://www.legislation.gov.uk/ukpga/1994/26/section/11) (naming a brand to show what a service is for, used honestly, does not infringe) | **Build** (as above). **Person:** check photos for logos on signs or packaging |
| No wording that tries to limit the duty to repair with reasonable care and skill ("no refunds", "not responsible for", "at your own risk") | [CRA 2015 s49](https://www.legislation.gov.uk/ukpga/2015/15/section/49), [s57](https://www.legislation.gov.uk/ukpga/2015/15/section/57) | **Build** (common phrases). **Person:** read any terms the shop adds |
| No fake urgency ("today only" when it isn't) | [DMCC Act 2024 Sch 20 para 7](https://www.legislation.gov.uk/ukpga/2024/13/schedule/20) | **Person.** The skeleton has no offers feature |
| Links only to WhatsApp, Google Maps, the shop's Google review page and `tel:`. trade.json sets `"mapLinks": ["google"]`, so core shows no Apple Maps button and refuses one. One exception: a `mailto:` to the shop's own email, because the law needs the email on the site (reg 6(1)(c), below). | Own rule | **Build** (every link on every finished page) |

## What the site must show

| Rule | Source | Checked by |
|---|---|---|
| Business name, geographic address, email | [E-Commerce Regulations 2002 reg 6(1)](https://www.legislation.gov.uk/uksi/2002/2013/regulation/6) | **Build** (core, live builds) |
| Where prices are shown, say whether they include VAT (and parts) | [reg 6(2)](https://www.legislation.gov.uk/uksi/2002/2013/regulation/6) | **Build:** a live build with any price needs `extra.priceNote` |
| A missing price shows "Ask in store", never an invented one | Own rule; knowledge/honesty-and-law.md | **Build:** a missing price always renders "Ask in store" |
| A warranty, if shown, also says it doesn't affect legal rights. For goods (refurbished phones) a guarantee must also give its contents, how to claim, the guarantor's name and address, how long it lasts and where it applies, and be available in writing on request | [CRA 2015 s30](https://www.legislation.gov.uk/ukpga/2015/15/section/30) (goods only; repairs are services, but the same line is shown for both) | **Build** adds the rights line. **Person:** the rest of the guarantee terms |
| What the site says about the service is binding: the repair steps ("we tell you the price before we start"), the warranty and the list of repairs must be true for this shop | [CRA 2015 s50](https://www.legislation.gov.uk/ukpga/2015/15/section/50) | **Build:** anything listed in `unconfirmed` stops a live build. **Person:** the owner confirms each item |

## What the shop must do offline (the site can't check these)

| Rule | Source |
|---|---|
| Show the selling price on phones and accessories for sale in the shop (the exception for adverts is why the website can say "Ask in store") | [Price Marking Order 2004 art 4](https://www.legislation.gov.uk/uksi/2004/102/article/4) |
| Never change or interfere with a phone's unique identifier (IMEI), or offer to | [Mobile Telephones (Re-programming) Act 2002 s1](https://www.legislation.gov.uk/ukpga/2002/31/section/1) |
| When buying phones: don't buy one you know or believe is stolen | [Theft Act 1968 s22](https://www.legislation.gov.uk/ukpga/1968/60/section/22) |
| Whether England needs a licence to deal in second-hand phones | UNVERIFIED: the gov.uk page tried (gov.uk/guidance/second-hand-goods-dealers) does not exist. Check with the local council before switching on "we buy phones" |
| Customers' phones hold personal data. Handle and wipe it with care | UNVERIFIED: ICO guidance not read for this skeleton |

## Where each check lives

- `trade/rules.js`: the word lists and the link rules.
- `trade/validate.js`: shop.json checks (runs inside core's build).
- `trade/check.js`: checks every finished page and photo name. Core runs it before anything is written.
- `tests/unit.js`: one passing and one failing case for each rule above that the build checks.
