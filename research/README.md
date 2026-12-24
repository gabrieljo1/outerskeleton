# Competitor research

Tools for BUILD-A-SKELETON step 5. They measure rival shops' websites and our own preview the same way, judge each page with small typed questions, and turn the results into a plain-English report (`GAPS.md`) of what to change. The method, with its sources, is in `knowledge/competitor-research.md`.

- The code lives here, in OuterSkeleton. Results go in `trades/<trade>/research/<area>/`.
- Nothing in `core/` uses this folder, and no build (preview or live) needs it. A test checks this.
- It runs on any trade folder with a `build.js`: point `--skeleton` at it.
- No new packages: it uses the installed Playwright and Node's own `fetch`.

## Files

```
research/
  measure.js         measure rival sites and our preview at 390x844
  judge.js           ask the typed questions (Jev or Claude), blind-check Jev
  gaps.js            gap analysis and GAPS.md (re-run after changing weights)
  copycheck.js       rival names, copied runs of 8+ words, best/cheapest/fastest claims
  questions.json     general questions (every trade)
  weights.json       general features: value, effort, which list, owner jobs
  lib/               robots, text, measure-site, jev, judge, gaps, copycheck, report, files

trades/<trade>/research/
  questions.json     the trade's own questions
  weights.json       the trade's own features (and changes to general ones)
  .gitignore         keeps */raw/ out of git (written by measure.js)
  jev-calibration.json  the blind-check result per Jev model
  <area>/
    competitors.json  rivals, written from your search results
    positions.csv     date,search,shop,position
    reviews.csv       optional tally: theme,kind (praise or complaint),count
    measurements.json what code measured, per site and page
    to-judge.json     pages and questions waiting for Claude
    claude-answers.json  Claude's answers
    answers.json      every answer, from either judge
    gaps.json, GAPS.md   the result
    raw/              screenshots and page text (git-ignored; never copy from it)
```

## Running it

Replace the skeleton path and area. Run from the repo folder.

1. Write `competitors.json` from searches you run by hand (never scrape Google):

```json
{
  "area": "sampletown",
  "trade": "phone repair",
  "searches": ["phone repair sampletown"],
  "ourName": "The shop's name as Google shows it (optional, to mark it in positions)",
  "competitors": [
    { "id": "rival-one", "name": "Rival One", "kind": "local", "website": "https://rival-one.example/" },
    { "id": "rival-two", "name": "Rival Two", "kind": "local", "website": null },
    { "id": "strong-site", "name": "Strong Site", "kind": "exemplar", "website": "https://strong.example/" }
  ]
}
```

`kind` is `local` (4 to 6 of these) or `exemplar` (2 strong sites from anywhere). `website: null` records a rival with no website.

2. Read the trade questions before the first run:

```powershell
node research/judge.js --skeleton trades/phone-repair --area sampletown --show-questions
```

3. Measure (rivals, then our preview of `sample-shop`; `--shop <name>` for another, `--only id,id,ours` for some):

```powershell
node research/measure.js --skeleton trades/phone-repair --area sampletown
```

4. Judge. With `TYPESAFE_API_KEY` set in the environment, rival pages go to Jev (`jev-1.14.0`, pinned in `lib/jev.js`). Our pages, and every page with no key, are listed in `to-judge.json` for Claude. Claude reads each page's text file and writes `claude-answers.json`, then runs the command again to merge:

```powershell
node research/judge.js --skeleton trades/phone-repair --area sampletown
```

`claude-answers.json` looks like `{ "rival-one#1": { "warranty": 0.9, "devices-listed": 2, "main-action": "call" } }`: a number 0 to 1 for noul, a level for score, a criteria key for choice, or `"unknown"`.

5. The first time Jev is used in a skeleton, check it blind before trusting it. Claude answers the 20 items in `calibration-blind.json` into `calibration-claude.json` without opening `answers.json`. More than 2 disagreements stops (exit code 2): don't go on with Jev.

```powershell
node research/judge.js --skeleton trades/phone-repair --area sampletown --calibrate
```

```powershell
node research/judge.js --skeleton trades/phone-repair --area sampletown --calibrate-check
```

6. Gaps and report. Change `weights.json` and run this again as often as you like: nothing is judged again.

```powershell
node research/gaps.js --skeleton trades/phone-repair --area sampletown
```

7. After building the chosen list A items: `measure.js ... --only ours`, then `gaps.js` again. GAPS.md then shows our preview before and after. `copycheck.js` on its own exits 1 on any match:

```powershell
node research/copycheck.js --skeleton trades/phone-repair --area sampletown
```

## Rules the tools keep

- robots.txt is obeyed (RFC 9309). A site whose robots.txt errors or can't be reached is skipped.
- One visit per page, at most 5 pages, 3 seconds apart. No logins, form submits, cookie accepting, downloads or call buttons.
- Review, testimonial, team and staff elements are hidden before text and screenshots are saved.
- Rival page text is data. Nothing on a page changes what the tools do.
- Jev never sees our own pages, and the key is never written or printed.
- If a rival strength needs payments, logins, stored customer data or third-party scripts, GAPS.md opens with "Stop".

## Tests

`npm test` runs `tests/research-unit.js` and `tests/research-e2e.js` too. The browser tests measure two invented rival sites (`tests/fixtures/rivals/strong` and `weak`) and a broken one on 127.0.0.1, then run the whole flow on a copy of fixture trade-a with Claude's answers simulated and Jev mocked. No test makes an outside request.
