# Honesty and UK law checklist

Not legal advice. These are what the official pages say, and what the build enforces.
Sources: **[notes]** = the author's own reading notes (some are unverified), **[earlier site]** = a shop site the author built before this, **[brief]** = the project brief, **[link]** = official page checked 2026-12-08 (UNVERIFIED where the detail couldn't be read).

## Nothing invented reaches a live site
- [ ] No invented prices, reviews, ratings or claims. Sample data is tagged `"sample": true`, shows a **Sample** label and fails a live build. **Enforced.** Sources: [brief], [notes].
- [ ] A live build stops on placeholders: TODO, TBC, lorem, example domains, the dummy postcode ZZ99, and Ofcom drama phone numbers. **Enforced.** Sources: [notes], [link: https://www.ofcom.org.uk/phones-and-broadband/phone-numbers/numbers-for-drama].
- [ ] Details taken from public sources (a Google listing, a shop sign) are listed in `unconfirmed` until the owner confirms them. A live build stops while any are listed. **Enforced.** Source: own decision (2026-12-09).
- [ ] Previews say so on screen and in print, and are hidden from search engines (noindex, plus `Disallow` in robots.txt). They go to `dist/preview/`, never to `dist/<shop>/`. **Enforced.** Source: [notes].
- [ ] Never describe something unbuilt as built, on the site or in a report. Source: [notes].
- [ ] Structured data never includes `aggregateRating` or `review`. **Enforced** (unit test). Source: [brief].

## Reviews
- [ ] The review card asks every customer, with no reward, and says "good or bad". Don't hand it out only to happy customers, and don't offer anything for a review. Source: [link: https://www.gov.uk/government/publications/fake-reviews] (CMA, under the DMCC Act 2024). UNVERIFIED: the exact wording of the bans is in the CMA208 guidance PDF, which wasn't read. Read it before adding any review feature.

## Dark patterns and prices
- [ ] No fake urgency, hidden fees, pre-ticked boxes, or "from" prices that never apply. Show "from" only when it's true. Sources: [notes], [link: https://www.gov.uk/government/publications/unfair-commercial-practices-cma207] (DMCC Act 2024 guidance). UNVERIFIED: whether CMA207 names drip pricing and fake urgency; see also the price transparency guidance [link: https://www.gov.uk/government/publications/price-transparency-cma209], not read.
- [ ] Prices must say whether they include tax and delivery. Source: [link: https://www.legislation.gov.uk/uksi/2002/2013/regulation/6], reg 6(2).

## Business details on the site
- [ ] Name, geographic address and email, all easy to find. Also the company register and number, and the VAT number if any. **Enforced** for a live build (name, address, email). Source: [link: Electronic Commerce (EC Directive) Regulations 2002, reg 6(1), above].
- [ ] A limited company also shows its registered number, registered office, where it is registered (England and Wales, Scotland or Northern Ireland) and its full name with Limited or Ltd. **Enforced** when `legal.companyNumber` is set. Source: [link: https://www.gov.uk/running-a-limited-company/signs-stationery-and-promotional-material].

## Privacy
- [ ] The privacy page is written from what the site really does: no cookies, no analytics, nothing stored, and the form only opens WhatsApp. A live build needs `privacyChecked` set to the date someone read it. **Enforced.** Sources: [earlier site], [notes].
- [ ] A privacy notice tells people why their data is used, how long it's kept and who it's shared with. Set `privacyRetention` in shop.json for the retention line. Source: [link: https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/the-right-to-be-informed/]. The page notes it is under review after the Data (Use and Access) Act.
- [ ] Cookies: none are set, so no consent banner is needed. Source: [link: ICO PECR cookies guidance, see security.md].

## Per trade (BUILD-A-SKELETON step 3)
- [ ] Look up the trade's UK rules on official sites (gov.uk, legislation.gov.uk, the regulator) and write RULES.md with a link for every rule. Enforce what the build can in `trade/validate.js`. For food, for example, start with [link: https://www.gov.uk/government/publications/allergen-guidance-for-food-businesses] and [link: https://www.gov.uk/government/publications/food-hygiene-rating-scheme] (both checked as loading; contents not read for this file).
