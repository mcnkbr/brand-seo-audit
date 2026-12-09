# Changelog

## Unreleased

- Local web dashboard (`npm run serve`): run audits, browse findings, fixes and history, CLI console.
- Fix: parse unquoted and reordered HTML attributes.

## 0.1.0

- Initial release: crawl a site, check indexing, technical SEO, content structure and AI
  readability, score it 0–100 and store every run as a local JSON file in `.audit/`.
- Commands: `run`, `list`, `show` (with `--fixes`), `findings`; table, JSON and CSV output.
- Honors robots.txt (`*` group Disallow/Allow, Crawl-delay), enforces the request rate, SSRF-safe
  fetching with per-hop redirect checks, optional PageSpeed Insights.
- Generates robots.txt, llms.txt and JSON-LD fix templates.
