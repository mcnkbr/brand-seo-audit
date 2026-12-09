# brand-seo-audit: Free Open-Source Technical SEO Audit CLI and Dashboard

**brand-seo-audit** is a free, open-source website SEO audit tool for Node.js. It crawls your site and
checks **indexing, technical SEO, content structure and AI readability** (`llms.txt`, robots.txt,
sitemap, JSON-LD). You get a 0–100 SEO score, prioritised findings with recommendations, and
ready-to-paste fixes. Use it from the command line or from a built-in local web dashboard.

[![CI](https://github.com/mcnkbr/brand-seo-audit/actions/workflows/ci.yml/badge.svg)](https://github.com/mcnkbr/brand-seo-audit/actions)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![Node 20+](https://img.shields.io/badge/node-%3E%3D20-brightgreen)
![Dependencies: 0](https://img.shields.io/badge/runtime%20dependencies-0-blue)

## Features

![brand-seo-audit dashboard showing the SEO score, findings and site health checks](docs/result.png)

- **SEO site crawler**: follows internal links and sitemap URLs, respects `robots.txt` and crawl-delay.
- **Technical SEO checks**: titles, meta descriptions, canonicals, Open Graph, viewport, redirects, broken links, heavy CSS/JS.
- **Indexing audit**: `noindex`, `Disallow: /`, missing `robots.txt` and `sitemap.xml`.
- **AI search readiness**: detects a missing `llms.txt` for ChatGPT, Claude and Perplexity crawlers.
- **Auto-generated fixes**: `robots.txt`, `llms.txt` and JSON-LD templates.
- **Optional PageSpeed Insights** scoring.
- **Local web dashboard** with score ring, findings, history and a CLI console.
- **No database, no account, no SaaS**: every run is a plain JSON file; export to JSON or CSV.
- **Zero runtime dependencies** and SSRF-safe crawling.

## Quick start

```bash
node bin/audit.js --domain example.com                 # crawl, score, save
node bin/audit.js findings --domain example.com --severity critical
node bin/audit.js show --domain example.com --fixes    # print generated fix templates
node bin/audit.js list --domain example.com
```

Needs Node 20+. No `npm install` is required to run it (ESLint is a dev-only dependency).

## Web dashboard

```bash
npm run serve            # http://127.0.0.1:4173  (--port, --host, --dir)
```

A zero-dependency local dashboard (`server.js`) that runs the same commands in-process: start audits, browse score, findings, generated fixes and run history, and use a CLI console. It binds to loopback only by default, has no authentication, rejects foreign `Host` headers and non-JSON POSTs, and blocks `--output`/`--dir` in the console. Do not expose it to a network.

## How it works

```mermaid
flowchart LR
  A[homepage] --> B[robots.txt]
  B --> C[sitemap.xml]
  C --> D[llms.txt]
  D --> E[crawl pages]
  E --> F[assets + redirects]
  F --> G[score + fixes]
  G --> H[(.audit/domain/run-*.json)]
```

1. Fetches the homepage, `robots.txt`, sitemap(s) and `llms.txt`.
2. Crawls internal pages (links and sitemap URLs) up to `--max-pages`, honouring robots.txt
   `Disallow`/`Allow` for `*` and `Crawl-delay`, at no more than `--rate` requests per second.
3. Applies per-page rules, checks redirects, broken links and CSS/JS asset sizes.
4. Optionally queries Google PageSpeed Insights (`--pagespeed`).
5. Scores the site, generates fixes and saves the run.

## Rules

| Category | Rules |
|---|---|
| INDEXING | `noindex-detected`, `missing-canonical`, `robots-disallow-all`, `missing-robots-txt`, `missing-sitemap-xml`, `site-unreachable` |
| TECHNICAL_SEO | title / meta description presence and length, `duplicate-title`, `missing-viewport`, Open Graph checks, `og-url-canonical-mismatch`, redirects, `broken-internal-link`, large CSS (>100 KB) / JS (>250 KB), PageSpeed < 50 |
| CONTENT_STRUCTURE | `missing-h1`, `multiple-h1` |
| AI_READABILITY | `missing-llms-txt` |

Severities are `CRITICAL`, `WARNING` and `INFO`.

## Scoring

Infrastructure (robots, sitemap, llms.txt) is worth 40 points and page quality 60. Page quality
drops with the weighted share of critical/warning/info findings per crawled page. The score never
goes below 15.

## Options

Run `node bin/audit.js --help`. Main ones: `--domain`, `--max-pages` (1–300, default 150),
`--concurrency` (2–8), `--rate`, `--pagespeed`, `--format table|json|csv`, `--output <file>`,
`--dir` (default `.audit`, or `AUDIT_DIR`), `--id <runId|latest>`, `--severity`, `--category`.

Copy `.env.example` to `.env` for `PAGESPEED_API_KEY` (optional) and `AUDIT_DIR`.

## Storage

Each run is one file: `.audit/<domain>/run-YYYYMMDDTHHMMSSZ.json` containing the score, summary and
all findings. A lock file prevents two audits writing the same domain at once. Delete the folder to
reset; it is gitignored.

## Security and limitations

- Only public hosts are crawled: private/loopback/link-local IPs (also via DNS) are refused and every
  redirect hop is re-checked.
- It reads static HTML only; client-side rendered content is not executed.
- Page-level rules for H1 and viewport apply to the homepage only.
- Audit results are heuristics, not a substitute for Search Console data.

## FAQ

**How do I run a technical SEO audit from the command line?**
`node bin/audit.js --domain example.com`, then `findings` or `show --fixes` to read the results.

**Does it check `llms.txt`?**
Yes. It reports a missing `llms.txt` and generates a starter file for AI crawlers.

**Where is my data stored?**
Only on your machine in `.audit/<domain>/run-*.json`. Nothing is uploaded.

**Can it replace Google Search Console?**
No. Results are crawl-based heuristics; use Search Console for real indexing and ranking data.

## Layout

```
bin/            CLI entry
src/cli         argument parsing, help, dispatch
src/commands    run, list, show, findings
src/core        crawler, rules, robots, sitemap, scoring, fixes, store
src/lib         safe fetch, lock, fs helpers
test/           unit and e2e tests (fake site, no network)
```

See [docs/architecture.md](docs/architecture.md), [CONTRIBUTING.md](CONTRIBUTING.md),
[SECURITY.md](SECURITY.md) and the [MIT license](LICENSE).
