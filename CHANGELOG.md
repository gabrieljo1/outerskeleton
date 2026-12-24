# Changelog

## 0.3.0 (2026-12-24)
- One repo: the phone-repair trade moved in as `trades/phone-repair/` and uses the shared `core/`. The starter `build.js` uses a trade's own copy of core if it has one, otherwise the shared one.
- A demo shop, The Mended Otter: invented details and drawn photos, built as a preview and hosted on GitHub Pages.
- Phone repair: the ban on vape wording now cites the law behind it (Tobacco and Related Products Regulations 2016, reg 43).
- Tests: all suites run side by side, the trade's tests run with the rest, and there is a linter with no packages (`npm run lint`). CI on GitHub Actions.
- Fixed in the tests: photos near the bottom of a long page were not scrolled into view before being checked, and one check never ran because it looked for a folder that had moved.

## Research tools (2026-12-09, core unchanged at 0.2.1)
- `research/`: competitor research before a trade is designed. `measure.js` (Playwright at 390x844, robots.txt obeyed, one visit per page), `judge.js` (typed questions answered by Jev or Claude into one answers.json, with a 20-answer blind check before Jev is trusted), `gaps.js` (MUST HAVE, OPENING, MATCH, SKIP, ordered by value / effort; GAPS.md with lists A to D) and `copycheck.js`.
- `knowledge/competitor-research.md`: the method, with sources.
- BUILD-A-SKELETON.md: new step 5, "Research competitors"; later steps renumbered 6 to 10.
- Tests: `tests/research-unit.js`, `tests/research-e2e.js`, two invented rival sites, and a check that a build works with research/ missing.

## 0.2.1 (2026-12-09)
- Fix: a theme.css (or any template) saved with Windows line endings (CRLF) no longer gets its styles blocked. Browsers turn CRLF into LF before checking an inline style against its CSP hash, so the build now writes and hashes LF-only pages.

## 0.2.0 (2026-12-09)
- `unconfirmed` in shop.json: facts the owner hasn't confirmed. Warnings in preview, and a live build stops until the list is empty.
- `photos` in shop.json: photos not tied to an item, cleaned like item photos. `address.photo` shows one in the directions block, and trade blocks get `photo(id)`.
- `mapLinks` in trade.json: link to Google Maps, Apple Maps or both (default both). The guard refuses a map site the trade left out.
- `trade/check.js`: an optional trade check on the finished pages, run before anything is written (embedded fonts cut out; `ctx.linksIn` lists a page's links). Starter file added.
- Ideas from building the phone-repair trade.

## 0.1.0 (2026-12-08)
- First version: core build (blocks, themes, print, structured data, security guard), the four knowledge checklists, BUILD-A-SKELETON.md, starter files, and unit and browser tests on two invented trades.
