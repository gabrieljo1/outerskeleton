# OuterSkeleton

Generates websites for small shops. Three layers:

1. `core/`: generic build code, with no trade or shop wording (a test checks this).
2. `trades/<trade>/`: one type of shop. Its look, words, rules, extra blocks and tests.
3. `trades/<trade>/clients/<shop>/`: one shop. A `shop.json` and photos.

`knowledge/` holds the checklists, each line with its source. `research/` holds the competitor research tools, which no build may depend on.

## Rules
- For a new trade, follow `BUILD-A-SKELETON.md`.
- Only `sample-shop` and `demo-shop` belong in this repo, and both are invented. Real shops go in a private repo (`.gitignore` and `npm run lint` both check).
- After changing core: run `npm run lint` and `npm test`, then bump `core/VERSION` and `package.json` together and add a line to `CHANGELOG.md`.
- Ask before installing anything. Core has no runtime packages.
- Research: never automate or scrape Google Search or Maps, obey robots.txt, never copy a rival's text, photos, logos or layout, and never write or print `TYPESAFE_API_KEY`. See `knowledge/competitor-research.md`.
