import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzePage } from '../../src/core/page-rules.js';
import { isPathAllowed, parseRobots } from '../../src/core/robots.js';
import { computeScore } from '../../src/core/score.js';
import { isSitemapIndex, sitemapLocs } from '../../src/core/sitemap.js';
import { isValidDomain, normalizeDomain } from '../../src/core/domains.js';
import { toCsv } from '../../src/core/export.js';
import { parseDotEnv } from '../../src/cli/dotenv.js';
import { parseOptions } from '../../src/cli/options.js';
import { extractAssetUrls, extractCanonicalUrl, extractInternalLinks, extractMetaContent, hasViewport } from '../../src/core/html.js';
import { goodPage } from '../../tests-support/fake-site.js';

test('minified HTML with unquoted attributes is parsed', () => {
  const html = '<head><meta content="width=device-width" name=viewport><meta content=hello name=description><link href=/c.css rel=stylesheet><link rel=canonical href=https://a.com/></head><a href=/x>x</a><a class=y href=\'/z\'>z</a><script src=/s.js></script>';
  assert.equal(hasViewport(html), true);
  assert.equal(extractMetaContent(html, 'name', 'description'), 'hello');
  assert.equal(extractCanonicalUrl(html), 'https://a.com/');
  assert.deepEqual(extractInternalLinks(html, 'https://a.com', 'a.com'), ['https://a.com/x', 'https://a.com/z']);
  assert.deepEqual(extractAssetUrls(html, 'https://a.com').map((a) => a.type), ['css', 'js']);
});

const analyze = (html, extra = {}) => analyzePage({ html, pageUrl: 'https://example.com/p', isHomepage: false, seenTitles: new Map(), domain: 'example.com', ...extra });
const rules = (r) => r.findings.map((x) => x.ruleId);

test('a healthy page has no findings', () => {
  assert.deepEqual(analyze(goodPage()).findings, []);
});

test('page rules: title, description, canonical, noindex', () => {
  const r = analyze('<html><head><title>x</title><meta name="robots" content="noindex,follow"></head></html>');
  assert.deepEqual(rules(r).sort(), ['missing-canonical', 'missing-meta-description', 'missing-opengraph', 'noindex-detected', 'suboptimal-title-length']);
  assert.equal(r.findings.find((x) => x.ruleId === 'noindex-detected').severity, 'CRITICAL');
});

test('homepage-only rules: h1 and viewport', () => {
  const html = '<html><head><title>A decent homepage title here</title></head><body><h1>a</h1><h1>b</h1></body></html>';
  const home = rules(analyze(html, { isHomepage: true }));
  assert.ok(home.includes('multiple-h1') && home.includes('missing-viewport'));
  assert.ok(!rules(analyze(html)).includes('missing-viewport'));
});

test('duplicate titles are reported on the second page only', () => {
  const seenTitles = new Map();
  const html = goodPage({ title: 'Same title shared by two pages' });
  assert.ok(!rules(analyze(html, { seenTitles })).includes('duplicate-title'));
  assert.ok(rules(analyze(html, { seenTitles, pageUrl: 'https://example.com/q' })).includes('duplicate-title'));
});

test('og:url must match canonical, ignoring trailing slash', () => {
  const ok = goodPage().replace('og:url" content="https://example.com/"', 'og:url" content="https://example.com"');
  assert.ok(!rules(analyze(ok)).includes('og-url-canonical-mismatch'));
  const bad = goodPage().replace('og:url" content="https://example.com/"', 'og:url" content="https://example.com/other"');
  assert.ok(rules(analyze(bad)).includes('og-url-canonical-mismatch'));
});

test('links and assets are extracted, external and static links are dropped', () => {
  const html = goodPage({
    links: ['/a', 'https://example.com/b#frag', 'https://other.com/x', '/logo.png', 'mailto:a@b.co', 'https://www.example.com/c'],
    extra: '<link rel="stylesheet" href="/s.css"><script src="https://cdn.x.com/a.js"></script>',
  });
  const r = analyze(html);
  assert.deepEqual(r.links, ['https://example.com/a', 'https://example.com/b', 'https://www.example.com/c']);
  assert.deepEqual(r.assets, [{ url: 'https://example.com/s.css', type: 'css' }, { url: 'https://cdn.x.com/a.js', type: 'js' }]);
});

test('robots.txt: groups, disallow-all, allow precedence, crawl-delay, sitemaps', () => {
  const r = parseRobots('User-agent: Googlebot\nDisallow: /g\n\nUser-agent: *\nDisallow: /private\nAllow: /private/ok\nCrawl-delay: 7\nSitemap: https://e.com/s.xml');
  assert.deepEqual(r.disallow, ['/private']);
  assert.equal(r.crawlDelay, 7);
  assert.equal(r.disallowAll, false);
  assert.equal(r.hasSitemapDirective, true);
  assert.equal(isPathAllowed(r, '/private/x'), false);
  assert.equal(isPathAllowed(r, '/private/ok/y'), true);
  assert.equal(isPathAllowed(r, '/g'), true);
  assert.equal(parseRobots('User-agent: *\nDisallow: /').disallowAll, true);
  assert.equal(parseRobots('User-agent: Bingbot\nDisallow: /').disallowAll, false);
  assert.equal(isPathAllowed(parseRobots('User-agent: *\nDisallow: /*.pdf$'), '/a.pdf'), false);
});

test('sitemap parsing', () => {
  const xml = '<urlset><url><loc> https://e.com/a </loc></url><url><loc>https://e.com/b</loc></url></urlset>';
  assert.deepEqual(sitemapLocs(xml), ['https://e.com/a', 'https://e.com/b']);
  assert.equal(isSitemapIndex(xml), false);
  assert.equal(isSitemapIndex('<sitemapindex><sitemap><loc>x</loc></sitemap></sitemapindex>'), true);
});

test('score: clean site is 100, infrastructure and defects lower it, floor is 15', () => {
  const base = { findings: [], pagesCrawled: 10, sslActive: true, hasRobotsTxt: true, hasSitemap: true };
  assert.equal(computeScore(base), 100);
  assert.equal(computeScore({ ...base, hasRobotsTxt: false, hasSitemap: false }), 84);
  const bad = Array.from({ length: 10 }, (_, i) => ({ ruleId: 'noindex-detected', severity: 'CRITICAL', url: `https://e.com/${i}` }));
  const score = computeScore({ ...base, findings: [...bad, { ruleId: 'robots-disallow-all', severity: 'CRITICAL' }], sslActive: false });
  assert.ok(score >= 15 && score < 30, `score was ${score}`);
});

test('domains and options', () => {
  assert.equal(normalizeDomain('HTTPS://www.Example.com/path?q=1'), 'example.com');
  assert.equal(isValidDomain('localhost'), false);
  const o = parseOptions(['--domain', 'https://Example.com', '--max-pages', '20', '--severity', 'critical'], {});
  assert.deepEqual([o.cmd, o.domain, o.maxPages, o.severity, o.dir], ['run', 'example.com', 20, 'CRITICAL', '.audit']);
  assert.equal(parseOptions(['show', '--domain', 'a.com'], { AUDIT_DIR: 'x' }).dir, 'x');
  assert.throws(() => parseOptions([]), /--domain is required/);
  assert.throws(() => parseOptions(['--domain', 'a.com', '--max-pages', '999']), /between 1 and 300/);
  assert.throws(() => parseOptions(['--domain', 'a.com', '--severity', 'bad']), /--severity/);
  assert.throws(() => parseOptions(['--domain', 'a.com', '--output', 'f.json']), /--output needs/);
  assert.throws(() => parseOptions(['nope', '--domain', 'a.com']), /Unknown command/);
});

test('csv quoting and .env parsing', () => {
  assert.equal(toCsv([{ a: 'x,y', b: 'say "hi"' }]), 'a,b\r\n"x,y","say ""hi"""\r\n');
  assert.deepEqual(parseDotEnv('# c\nA=1\nexport B="two words"\n'), { A: '1', B: 'two words' });
});
