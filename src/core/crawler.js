import {
  CSS_MAX_BYTES, JS_MAX_BYTES, MAX_ASSETS_CHECKED, MAX_ROBOTS_CRAWL_DELAY_SEC, MAX_SUB_SITEMAPS, SEVERITIES,
} from '../constants.js';
import { BlockedHostError, createFetcher } from '../lib/safe-fetch.js';
import { generateFixes } from './fixes.js';
import { extractTitle, normalizeComparableUrl, toCrawlUrl } from './html.js';
import { analyzePage, makeFinding } from './page-rules.js';
import { isPathAllowed, parseRobots } from './robots.js';
import { computeScore } from './score.js';
import { isSitemapIndex, sitemapLocs } from './sitemap.js';

const isHtml = (res) => !res.headers.get('content-type') || /html/i.test(res.headers.get('content-type'));

// null on any failure, including blocked hosts: a bad subpage or asset must not abort the audit
async function soft(fn) {
  try { return await fn(); } catch { return null; }
}

/**
 * Crawls a site and audits it. Resolves a run-shaped object: score, findings and a summary.
 * Throws only for an invalid or blocked target; an unreachable site becomes a "site-unreachable" finding.
 *
 * opts: { maxPages, concurrency, rate, pagespeed, pagespeedKey, timeoutMs }
 * deps: { fetcher | fetchFn, lookup, sleep, now } - injected by tests
 */
export async function auditSite(domain, opts = {}, deps = {}) {
  const {
    maxPages = 150, concurrency = 6, rate = 6, pagespeed = false, pagespeedKey, timeoutMs = 8000,
  } = opts;
  const now = deps.now ?? Date.now;
  const fetcher = deps.fetcher ?? createFetcher({
    fetchFn: deps.fetchFn, lookup: deps.lookup, sleep: deps.sleep, now,
    minDelayMs: Math.max(80, Math.floor(1000 / rate)), timeoutMs,
  });
  const baseUrl = `https://${domain}`;
  const findings = [];
  const seenTitles = new Map();
  const redirecting = new Map();
  const outgoing = new Map();
  const assets = new Map();
  const collect = (r) => {
    findings.push(...r.findings);
    for (const a of r.assets) if (!assets.has(a.url)) assets.set(a.url, a.type);
  };
  const noteRedirect = (url, chain) => {
    if (!chain.length) return;
    const hop = chain[0];
    const key = normalizeComparableUrl(url, baseUrl);
    if (key) redirecting.set(key, { statusCode: hop.statusCode, location: hop.location });
    findings.push(makeFinding('INDEXING', 'WARNING', 'http-3xx-redirect', `3XX Redirect Detected (${hop.statusCode})`,
      `${url} responded with HTTP ${hop.statusCode} redirecting to ${hop.location}.`,
      url === baseUrl
        ? 'Ensure canonical links and sitemaps point directly to the final destination URL to avoid unnecessary redirect hops.'
        : 'Update internal links and XML sitemaps to point directly to the final destination URL to preserve crawl budget.',
      url));
  };

  // 1. homepage
  let homeHtml = '';
  let statusCode = 0;
  let sslActive = true;
  const started = now();
  let latencyMs = 0;
  try {
    const res = await fetcher.request(baseUrl, { timeout: 12000 });
    latencyMs = now() - started;
    statusCode = res.status;
    noteRedirect(baseUrl, res.redirects);
    homeHtml = res.body;
  } catch (e) {
    if (e instanceof BlockedHostError) throw new Error(`target prohibited by security policy: ${e.message}`);
    latencyMs = now() - started;
    sslActive = false;
    findings.push(makeFinding('TECHNICAL_SEO', 'CRITICAL', 'site-unreachable', 'Site Unreachable or SSL Handshake Failed',
      `An error occurred while connecting to ${baseUrl}: ${e?.cause?.code ?? e?.message ?? e}`,
      'Ensure your domain is active, DNS records are resolved, and a valid SSL certificate is installed.', baseUrl));
  }

  if (statusCode >= 400) {
    findings.push(makeFinding('INDEXING', 'CRITICAL', 'http-error-status', `Homepage Returned HTTP Error Status (${statusCode})`,
      `The homepage responded with an HTTP ${statusCode} status code.`,
      'Check server routing, redirect loops, and server error logs.', baseUrl));
  } else if (statusCode > 0) {
    const r = analyzePage({ html: homeHtml, pageUrl: baseUrl, isHomepage: true, seenTitles, domain });
    // analyzePage only registers titles of subpages, so seed the homepage's own title
    const homeTitle = extractTitle(homeHtml);
    if (homeTitle) seenTitles.set(homeTitle.toLowerCase(), baseUrl);
    collect(r);
    outgoing.set(baseUrl, r.links);
  }
  const homeOk = statusCode > 0 && statusCode < 400;

  // 2. robots.txt
  let robots = parseRobots('');
  let hasRobotsTxt = false;
  const robotsRes = await soft(() => fetcher.request(`${baseUrl}/robots.txt`));
  if (robotsRes) {
    if (robotsRes.status === 200) {
      hasRobotsTxt = true;
      robots = parseRobots(robotsRes.body);
      if (robots.disallowAll) {
        findings.push(makeFinding('INDEXING', 'CRITICAL', 'robots-disallow-all', 'Critical: robots.txt Blocks All Crawlers (Disallow: /)',
          "Your robots.txt contains a 'Disallow: /' rule, instructing search bots not to crawl the entire website.",
          'Allow indexing by removing or scoping down the Disallow directive in robots.txt.'));
      }
      if (robots.crawlDelay > 5) {
        findings.push(makeFinding('TECHNICAL_SEO', 'WARNING', 'robots-high-crawl-delay', `High Crawl-Delay Specified (${robots.crawlDelay}s)`,
          `robots.txt defines a ${robots.crawlDelay} second crawl-delay. This may throttle search engines and delay index updates.`,
          'Reduce Crawl-delay to 1-2 seconds or let search engine auto-rate limiters manage crawl rate.'));
      }
      if (!robots.hasSitemapDirective) {
        findings.push(makeFinding('INDEXING', 'INFO', 'robots-missing-sitemap-directive', 'robots.txt Missing Sitemap Directive',
          "robots.txt does not declare a 'Sitemap: ...' line directing search bots to your XML sitemap.",
          "Add 'Sitemap: https://yourdomain.com/sitemap.xml' to the bottom of robots.txt."));
      }
      if (robots.crawlDelay) fetcher.setMinDelay(Math.min(robots.crawlDelay, MAX_ROBOTS_CRAWL_DELAY_SEC) * 1000);
    } else {
      findings.push(makeFinding('INDEXING', 'WARNING', 'missing-robots-txt', 'robots.txt File Not Found (404)',
        'Search engines cannot locate a robots.txt file to guide crawling behavior.',
        'Place a valid robots.txt file in the root directory of your site.'));
    }
  }

  // 3. sitemap.xml
  let hasSitemap = false;
  let sitemapUrls = [];
  const sitemapRes = await soft(() => fetcher.request(`${baseUrl}/sitemap.xml`));
  if (sitemapRes) {
    if (sitemapRes.status === 200) {
      hasSitemap = true;
      if (isSitemapIndex(sitemapRes.body)) {
        for (const sub of sitemapLocs(sitemapRes.body).slice(0, MAX_SUB_SITEMAPS)) {
          const subRes = await soft(() => fetcher.request(sub));
          if (subRes && subRes.status < 400) sitemapUrls.push(...sitemapLocs(subRes.body));
        }
      } else {
        sitemapUrls = sitemapLocs(sitemapRes.body);
      }
    } else {
      findings.push(makeFinding('INDEXING', 'WARNING', 'missing-sitemap-xml', 'sitemap.xml File Not Found (404)',
        'An XML sitemap is required for search engines to discover and index all site pages quickly.',
        'Generate an XML sitemap and submit it to Google Search Console.'));
    }
  }

  // 4. llms.txt
  const llmsRes = await soft(() => fetcher.request(`${baseUrl}/llms.txt`, { mode: 'none' }));
  const hasLlmsTxt = llmsRes?.status === 200;
  if (llmsRes && !hasLlmsTxt) {
    findings.push(makeFinding('AI_READABILITY', 'INFO', 'missing-llms-txt', 'llms.txt Standard File Missing',
      'The llms.txt standard helps AI search engines (ChatGPT, Claude, Perplexity) parse your domain content accurately.',
      'Deploy an llms.txt file to your root directory using the template provided in the run summary (show --fixes).'));
  }

  // 5. build the crawl queue: sitemap URLs first, then links found on the homepage
  const discovered = new Set([baseUrl]);
  const queued = new Set([baseUrl, `${baseUrl}/`]);
  const queue = [];
  const queueLimit = Math.max(0, maxPages - (homeOk ? 1 : 0));
  let blockedByRobots = 0;
  const enqueue = (raw) => {
    const url = toCrawlUrl(raw, baseUrl, domain);
    if (!url) return;
    discovered.add(url);
    if (queued.has(url) || queue.length >= queueLimit) return;
    queued.add(url);
    if (!isPathAllowed(robots, new URL(url).pathname)) { blockedByRobots++; return; }
    queue.push(url);
  };
  sitemapUrls.forEach(enqueue);
  (outgoing.get(baseUrl) ?? []).forEach(enqueue);

  // 6. crawl internal pages
  let pagesCrawled = homeOk ? 1 : 0;
  let cursor = 0;
  async function worker() {
    while (cursor < queue.length) {
      const pageUrl = queue[cursor++];
      const res = await soft(() => fetcher.request(pageUrl));
      if (!res) continue; // unreachable subpage must not abort the audit
      pagesCrawled++;
      noteRedirect(pageUrl, res.redirects);
      if (res.status >= 400) {
        findings.push(makeFinding('INDEXING', 'CRITICAL', 'broken-internal-link', `Broken Internal Link (${res.status})`,
          `${pageUrl} returned HTTP status code ${res.status}.`,
          'Update this internal link or set up a 301 redirect to an active page.', pageUrl));
        continue;
      }
      if (!isHtml(res)) continue;
      const r = analyzePage({ html: res.body, pageUrl, isHomepage: false, seenTitles, domain });
      collect(r);
      outgoing.set(pageUrl, r.links);
      r.links.forEach((l) => discovered.add(l));
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.min(8, Math.max(2, concurrency)), queue.length) }, worker));

  // 7. pages that link to a redirecting URL
  for (const [source, targets] of outgoing) {
    const seen = new Set();
    const hits = [];
    for (const target of targets) {
      const key = normalizeComparableUrl(target, baseUrl);
      const info = key && !seen.has(key) && redirecting.get(key);
      if (info) { seen.add(key); hits.push({ target, ...info }); }
    }
    if (!hits.length) continue;
    const examples = hits.slice(0, 3).map((h) => `${h.target} -> ${h.location} (HTTP ${h.statusCode})`).join('; ');
    findings.push(makeFinding('INDEXING', 'WARNING', 'page-links-to-redirect', `Page Has Links to Redirect (${hits.length})`,
      `${source} links to redirecting URL(s): ${examples}${hits.length > 3 ? ` (+${hits.length - 3} more)` : ''}.`,
      `Update outgoing link(s) on ${source} to point directly to the final destination URL(s) (e.g. ${hits[0].location}).`, source));
  }

  // 8. CSS / JS weight
  const assetEntries = [...assets].slice(0, MAX_ASSETS_CHECKED);
  let assetCursor = 0;
  async function assetWorker() {
    while (assetCursor < assetEntries.length) {
      const [url, type] = assetEntries[assetCursor++];
      const size = await soft(() => assetSize(fetcher, url));
      const max = type === 'css' ? CSS_MAX_BYTES : JS_MAX_BYTES;
      if (size === null || size === undefined || size <= max) continue;
      const kb = Math.round(size / 1024);
      const limit = Math.round(max / 1024);
      findings.push(type === 'css'
        ? makeFinding('TECHNICAL_SEO', 'WARNING', 'css-file-too-large', `CSS File Size Too Large (${kb} KB)`,
          `Stylesheet ${url} is ${kb} KB (exceeds ${limit} KB threshold), which can block rendering and delay First Contentful Paint.`,
          'Minify CSS, purge unused styles, and split critical CSS to keep stylesheets under 100 KB.', url)
        : makeFinding('TECHNICAL_SEO', 'WARNING', 'js-file-too-large', `JavaScript File Size Too Large (${kb} KB)`,
          `Script ${url} is ${kb} KB (exceeds ${limit} KB threshold), which increases parse/execution time and hurts Core Web Vitals.`,
          'Code-split large JavaScript bundles, tree-shake unused dependencies, and defer non-critical scripts.', url));
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, assetEntries.length) }, assetWorker));

  // 9. optional PageSpeed Insights
  let pageSpeed;
  if (pagespeed && homeOk) {
    pageSpeed = await fetchPageSpeed(baseUrl, pagespeedKey, deps.fetchFn ?? globalThis.fetch);
    if (pageSpeed && pageSpeed.performanceScore > 0 && pageSpeed.performanceScore < 50) {
      findings.push(makeFinding('TECHNICAL_SEO', 'WARNING', 'low-pagespeed-score', `Low Mobile PageSpeed Score (${pageSpeed.performanceScore}/100)`,
        `Mobile performance score is ${pageSpeed.performanceScore}/100 (LCP: ${pageSpeed.lcpMs}ms, CLS: ${pageSpeed.cls}).`,
        'Compress images, eliminate render-blocking resources, and optimize TTFB.', baseUrl));
    }
  }

  const rank = (s) => SEVERITIES.indexOf(s);
  findings.sort((a, b) => rank(a.severity) - rank(b.severity) || (a.url ?? '').localeCompare(b.url ?? '') || a.ruleId.localeCompare(b.ruleId));
  findings.forEach((x, i) => { x.id = `fnd-${String(i + 1).padStart(4, '0')}`; });

  const pagesDiscovered = Math.max(discovered.size, sitemapUrls.length, pagesCrawled);
  return {
    domain,
    score: computeScore({ findings, pagesCrawled, sslActive, hasRobotsTxt, hasSitemap }),
    issuesCount: findings.length,
    pagesDiscovered,
    pagesCrawled,
    findings,
    summary: {
      pagesCrawled,
      pagesDiscovered,
      pagesBlockedByRobots: blockedByRobots,
      responseTimeMs: latencyMs,
      hasRobotsTxt,
      hasSitemap,
      hasLlmsTxt,
      sslActive,
      ...(pageSpeed ? { pageSpeed } : {}),
      generatedFixes: generateFixes({ domain, hasRobotsTxt, hasLlmsTxt }),
    },
  };
}

async function assetSize(fetcher, url) {
  const head = await fetcher.request(url, { method: 'HEAD' });
  const len = head.headers.get('content-length');
  if (len && /^\d+$/.test(len.trim())) return Number(len.trim());
  if (head.status >= 400 && head.status !== 405 && head.status !== 501) return null;
  const get = await fetcher.request(url, { mode: 'size' });
  return get.status < 400 ? get.bytes : null;
}

async function fetchPageSpeed(url, key, fetchFn) {
  try {
    const api = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile${key ? `&key=${encodeURIComponent(key)}` : ''}`;
    const res = await fetchFn(api, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) return undefined;
    const d = await res.json();
    const lh = d.lighthouseResult;
    return {
      performanceScore: Math.round((lh?.categories?.performance?.score ?? 0) * 100),
      lcpMs: Math.round(lh?.audits?.['largest-contentful-paint']?.numericValue ?? 0),
      cls: Number((lh?.audits?.['cumulative-layout-shift']?.numericValue ?? 0).toFixed(3)),
    };
  } catch {
    return undefined;
  }
}
