# Architecture

```
bin/audit.js → cli/main.js → commands/{run,inspect} → core/crawler.js → lib/safe-fetch.js
                                                   ↘ core/store.js (JSON files)
```

- **cli/**: `options.js` validates flags, `main.js` builds the context and routes the command.
  JSON/CSV output goes to stdout, progress to stderr.
- **core/context.js**: wires store, output and `crawlerDeps` (`fetchFn`, `lookup`, `sleep`, `now`) so
  tests can run the whole flow against `tests-support/fake-site.js`.
- **core/crawler.js** (`auditSite`): homepage → robots → sitemap → llms.txt → bounded worker queue →
  redirect/broken-link pass → assets → optional PageSpeed → `score.js` + `fixes.js`.
- **core/page-rules.js**: pure per-page rules returning findings via `makeFinding`.
- **lib/safe-fetch.js**: manual redirect following, SSRF check per hop, byte caps, request throttle.
- **core/store.js**: one JSON file per run under `<dir>/<domain>/`; `withLock` (pid lock file)
  serialises writers. Run ids are validated against a strict regex.

## Adding a rule

Add it to `page-rules.js` (per page) or `crawler.js` (site level) with a stable `ruleId`, add a test,
and list it in the README.
