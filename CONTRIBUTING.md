# Contributing

```bash
nvm use      # Node 20+, see .nvmrc
npm install  # dev tools only (ESLint), the tool itself has no runtime dependencies
npm run lint
npm test
```

Tests use the in-memory fake site in `tests-support/fake-site.js` and never touch the network.

## Branches and commits

Keep `main` green and work in short-lived branches (`feat/...`, `fix/...`, `docs/...`). Commit
messages follow [Conventional Commits](https://www.conventionalcommits.org/).

## Before opening a PR

- `npm run lint` and `npm test` pass
- new behaviour has a test (a new rule needs a unit test in `test/unit/core.test.js`)
- `CHANGELOG.md` has a line under Unreleased
- if rule IDs, scoring or the stored JSON shape changed, say so

## Adding a rule

Per-page rules live in `src/core/page-rules.js`, site-level checks in `src/core/crawler.js`. Use
`makeFinding` with a stable `ruleId`, add a fix template in `src/core/fixes.js` if useful, and
document the rule in the README table.

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md). No runtime
dependencies, please.
