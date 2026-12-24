# Graphic design checklist (type, print, QR, photos)

Sources: **[notes]** = the author's own reading notes (some are unverified), **[earlier site]** = a shop site the author built before this, **[brief]** = the project brief, **[link]** = checked 2026-12-08, **[practice]** = common practice, not checked against a source.

## Type
- [ ] Body text 15-25px on screen, line spacing 120-145%, lines of 45-90 characters. Core uses 16-17px with 1.5 line height (a little looser, so it survives WCAG text-spacing) and caps paragraphs at 68ch. Source: [link: https://practicaltypography.com/summary-of-key-rules.html].
- [ ] One display style for names and headings and one body style. A variable font's width and weight axes give contrast without a second family. Source: [earlier site].
- [ ] Prices and times use tabular figures so they line up. Source: [notes].
- [ ] All-caps only for short display text, never for paragraphs. Source: [practice].

## Colour
- [ ] A neutral base, one brand colour, one accent. Check every text pair for contrast before choosing. **Enforced** by the build. Sources: [notes], [link: WCAG 2.2 SC 1.4.3].
- [ ] Print the QR black on white, whatever the theme. Source: [practice]. The decoder tests pass with black on white only.

## Print (A4 poster, A6 review card)
- [ ] A4 is 210x297mm and is a valid `@page size` keyword. A6 (105x148mm) is not a keyword, so give it in mm. **Tested:** the PDF page size and the one-page fit. Source: [link: https://developer.mozilla.org/en-US/docs/Web/CSS/@page/size].
- [ ] Size print items in mm and pt, not px. Source: [practice].
- [ ] Previews print with the "Preview, not live" strip, so a draft poster can't be put up by mistake. Source: own decision.
- [ ] Poster: shop name, one line about it, a large QR to the site, phone, hours and address. Nothing that goes out of date quickly, like prices. Source: [practice].

## QR codes
- [ ] Leave a white margin of at least 4 modules on every side (the quiet zone). **Built in.** Source: [link: https://www.qrcode.com/en/howto/code.html].
- [ ] Short URLs make smaller, easier-to-scan codes. The encoder stops at about 200 characters. Source: [practice].
- [ ] Decode every generated code before printing. **Tested** with jsQR on the rendered SVG. Source: own decision.
- [ ] Print the poster QR large (110mm here) and the card QR at least about 50mm, and test with a phone from the distance people will stand at. Source: [practice]. Not tested on paper.

## Photos and imagery
- [ ] Use the shop's own photos of real products. No stock photos presented as the shop's. Source: [notes], [brief].
- [ ] Photos of products in use may sell better than flat lays. Source: [notes]. The 20-30% figure there is unsourced.
- [ ] Licence every font and image. Sources: [notes], [earlier site].
- [ ] Line icons drawn in-house (inline SVG, currentColor). No brand logos (WhatsApp, Google) without checking their brand rules. Source: [practice].
