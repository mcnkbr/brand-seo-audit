import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { findings, list, run, show } from '../../src/commands/index.js';
import { createContext } from '../../src/core/context.js';
import { auditSite } from '../../src/core/crawler.js';
import { parseOptions } from '../../src/cli/options.js';
import { createFakeSite, goodPage } from '../../tests-support/fake-site.js';

const SITE = () => ({
  '/': goodPage({ links: ['/a', '/gone', '/moved', '/private/x'], extra: '<link rel="stylesheet" href="/big.css"><script src="/small.js"></script>' }),
  '/a': goodPage({ title: 'Page A has its own unique title' }),
  '/sitemap-only': goodPage({ title: 'Only reachable through the sitemap' }),
  '/moved': { status: 301, headers: { location: '/a' } },
  '/private/x': goodPage({ title: 'Should never be fetched at all' }),
  '/big.css': { headers: { 'content-type': 'text/css', 'content-length': String(300 * 1024) } },
  '/small.js': { headers: { 'content-type': 'text/javascript', 'content-length': '1024' } },
  '/robots.txt': 'User-agent: *\nDisallow: /private\n',
  '/sitemap.xml': '<urlset><url><loc>https://example.com/a</loc></url><url><loc>https://example.com/sitemap-only</loc></url></urlset>',
});

const audit = (pages, opts = {}) => {
  const site = createFakeSite(pages);
  return auditSite('example.com', { rate: 1000, ...opts }, { fetchFn: site.fetchFn, lookup: site.lookup, sleep: async () => {} }).then((r) => ({ ...r, hits: site.hits }));
};

test('full audit of a small site', async () => {
  const r = await audit(SITE());
  const byRule = (id) => r.findings.filter((x) => x.ruleId === id);

  assert.equal(r.pagesCrawled, 5); // home, /a, /gone, /moved, /sitemap-only
  assert.ok(!r.hits.some((h) => h.includes('/private/x')), 'robots.txt Disallow must be honoured');
  assert.equal(r.summary.pagesBlockedByRobots, 1);

  assert.equal(byRule('broken-internal-link')[0].url, 'https://example.com/gone');
  assert.equal(byRule('http-3xx-redirect')[0].url, 'https://example.com/moved');
  assert.equal(byRule('page-links-to-redirect')[0].url, 'https://example.com');
  assert.equal(byRule('css-file-too-large').length, 1);
  assert.equal(byRule('js-file-too-large').length, 0);
  assert.equal(byRule('missing-llms-txt').length, 1);
  assert.equal(byRule('robots-missing-sitemap-directive').length, 1);
  assert.equal(byRule('missing-robots-txt').length, 0);

  assert.equal(r.summary.hasRobotsTxt, true);
  assert.equal(r.summary.hasSitemap, true);
  assert.equal(r.summary.hasLlmsTxt, false);
  assert.match(r.summary.generatedFixes.llmsTxt, /# example\.com/);
  assert.equal(r.summary.generatedFixes.robotsTxt, undefined);
  assert.equal(r.issuesCount, r.findings.length);
  assert.ok(r.score >= 15 && r.score < 100);
  // critical first, ids sequential
  assert.equal(r.findings[0].severity, 'CRITICAL');
  assert.equal(r.findings[0].id, 'fnd-0001');
});

test('--max-pages caps the crawl including the homepage', async () => {
  const r = await audit(SITE(), { maxPages: 2 });
  assert.equal(r.pagesCrawled, 2);
});

test('missing site-level files are reported and fixes generated', async () => {
  const r = await audit({ '/': goodPage() });
  const rules = r.findings.map((x) => x.ruleId);
  for (const id of ['missing-robots-txt', 'missing-sitemap-xml', 'missing-llms-txt']) assert.ok(rules.includes(id), id);
  assert.match(r.summary.generatedFixes.robotsTxt, /Sitemap: https:\/\/example\.com\/sitemap\.xml/);
});

test('robots.txt Disallow: / is critical', async () => {
  const r = await audit({ '/': goodPage(), '/robots.txt': 'User-agent: *\nDisallow: /\n' });
  assert.equal(r.findings.find((x) => x.ruleId === 'robots-disallow-all').severity, 'CRITICAL');
});

test('sitemap index is followed', async () => {
  const r = await audit({
    '/': goodPage(),
    '/sitemap.xml': '<sitemapindex><sitemap><loc>https://example.com/s1.xml</loc></sitemap></sitemapindex>',
    '/s1.xml': '<urlset><url><loc>https://example.com/deep</loc></url></urlset>',
    '/deep': goodPage({ title: 'A page found through a sub-sitemap' }),
  });
  assert.equal(r.pagesCrawled, 2);
});

test('an unreachable site is a finding, not a crash; a private target is refused', async () => {
  const r = await audit({ '/': new Error('connect ECONNREFUSED') });
  assert.equal(r.findings[0].ruleId, 'site-unreachable');
  assert.equal(r.pagesCrawled, 0);
  const site = createFakeSite({});
  await assert.rejects(
    auditSite('example.com', {}, { fetchFn: site.fetchFn, lookup: async () => [{ address: '10.0.0.1', family: 4 }] }),
    /prohibited by security policy/,
  );
});

test('homepage HTTP error is critical', async () => {
  const r = await audit({ '/': { status: 503, body: 'down' } });
  assert.equal(r.findings.find((x) => x.ruleId === 'http-error-status').severity, 'CRITICAL');
});

test('run, list, show and findings share one JSON store', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brand-audit-e2e-'));
  const site = createFakeSite(SITE());
  const lines = [];
  const make = (argv, extra = {}) => createContext(parseOptions(['--domain', 'example.com', '--dir', dir, '--rate', '1000', ...argv], {}), {
    cwd: dir,
    out: (s) => lines.push(s),
    log: () => {},
    crawlerDeps: { fetchFn: site.fetchFn, lookup: site.lookup, sleep: async () => {} },
    ...extra,
  });
  try {
    const saved = await run(make(['--format', 'json']));
    assert.match(saved.id, /^run-\d{8}T\d{6}Z$/);
    assert.equal(JSON.parse(lines.join('')).id, saved.id);
    const onDisk = JSON.parse(await readFile(join(dir, 'example.com', `${saved.id}.json`), 'utf8'));
    assert.equal(onDisk.score, saved.score);

    lines.length = 0;
    const runs = await list(make([]));
    assert.equal(runs.length, 1);
    assert.match(lines.join(''), new RegExp(saved.id));

    lines.length = 0;
    await show(make(['show', '--fixes']));
    assert.match(lines.join(''), /example\.com\s+score \d+\/100/);
    assert.match(lines.join(''), /--- llms\.txt ---/);

    lines.length = 0;
    const crit = await findings(make(['findings', '--severity', 'critical', '--format', 'csv']));
    assert.ok(crit.length > 0 && crit.every((x) => x.severity === 'CRITICAL'));
    assert.match(lines.join(''), /^id,severity,category,ruleId,url,title,message,recommendation\r\n/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
