# Web design checklist

Sources: **[notes]** = the author's own reading notes (some come from social videos and are unverified), **[earlier site]** = a shop site the author built before this, **[brief]** = the project brief, **[link]** = official page, checked 2026-12-08.
Numbers that come from social videos are claims without a source. Use them as ideas, not facts.

## Look: each trade its own
- [ ] No purple or blue gradients, no Inter, no bento grids of mixed-size cards, no glass effects, no sparkline decoration, no side accent borders. These read as AI-made. **Enforced:** the build refuses gradients, `backdrop-filter` and Inter in any theme. Source: [notes].
- [ ] Each trade gets its own colours, bundled fonts and imagery. Change type and layout as well as colour: width and weight, case, corner radius, rule weight, `layout.header` (band or stack) and `layout.list` (rows or cards). **Tested:** the two fixture trades must differ in at least five of these. Source: [brief], [earlier site].
- [ ] Pick fonts from Google Fonts by the mood of the trade, not by default. Bundle the `.woff2` with its `OFL.txt`. **Enforced:** a font with no licence file next to it stops the build. Sources: [notes], [link: https://github.com/google/fonts].
- [ ] Try a neutral base with one unexpected accent colour. Source: [notes]. This is taste advice from a short video.
- [ ] A reference DESIGN.md (awesome-design-md) or a moodboard helps before styling. Source: [notes]. Read any tool before installing it.

## Layout and behaviour
- [ ] Design for 390x844 first, and check 1440x900. **Tested** at both sizes. Source: [earlier site].
- [ ] Put what customers came for first (the price list), not a homepage. Source: [notes]. The claimed sales lift there is unsourced.
- [ ] Show filters when there are many items. Source: [notes]. The 76% figure is unsourced.
- [ ] Bottom tab bar on phones, top bar on wide screens. Sheets close by swipe, close button, Escape or tapping outside, and focus goes back to where it was. Toasts for quick confirmations. **Tested.** Sources: [earlier site], [notes].
- [ ] Respect safe-area insets, balance headlines and use tabular numbers for prices and times. Source: [notes].
- [ ] The page works with JavaScript off: every block shows, item details show inline, and the enquiry becomes one box that opens WhatsApp. **Tested.** Source: [earlier site].
- [ ] Long names step down in size and wrap without sideways scrolling. **Tested** with a 72-character name full of markup. Source: [earlier site].

## Accessibility (WCAG 2.2)
- [ ] Text contrast 4.5:1 and UI parts 3:1. **Enforced:** every theme pair is checked by the build. Source: [link: https://www.w3.org/TR/WCAG22/, SC 1.4.3 and 1.4.11].
- [ ] Touch targets at least 44x44 CSS px for buttons, tabs, chips, form tiles and footer links. **Tested.** Source: [link: WCAG 2.2 SC 2.5.5 (AAA, 44px); SC 2.5.8 (AA) asks only 24px]. 44 is the project's choice.
- [ ] Focus is always visible (3px outline) and not hidden behind the bottom bar (scroll padding). **Tested** (outline). Source: [link: WCAG 2.2 SC 2.4.7, 2.4.11].
- [ ] A skip link, one `h1`, labelled sections, `aria-pressed` on filters, `aria-current` on tabs, errors linked by `aria-describedby`, and status messages in `aria-live`. **Tested** (skip link, h1, errors, filter count). Source: [earlier site].
- [ ] Every photo has alt text that describes it, not a file name. **Enforced.** Source: [link: WCAG 2.2 SC 1.1.1], [notes].
- [ ] Reflow at 320px and text spacing don't break the layout. Not tested at 320px yet. Source: [link: WCAG 2.2 SC 1.4.10 and 1.4.12].
- [ ] Reduced motion turns off smooth scrolling and animations. **Tested.** Source: [earlier site].

## Testing
- [ ] Click through every interaction in a real browser at both sizes, and keep screenshots. Source: [notes]. This project drives Playwright from Node; the Playwright CLI isn't installed.
