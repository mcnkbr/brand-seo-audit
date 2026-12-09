/**
 * Site health score, 0-100 (floor 15). 40 points for site-level infrastructure (HTTPS, robots.txt, sitemap)
 * and 60 for page quality, weighted by how many of the crawled pages carry critical or warning findings,
 * with a diminishing per-rule penalty so a single repeated issue cannot wipe out the score.
 */
export function computeScore({ findings, pagesCrawled, sslActive, hasRobotsTxt, hasSitemap }) {
  let infra = 40;
  if (!sslActive) infra -= 15;
  if (!hasRobotsTxt) infra -= 8;
  if (!hasSitemap) infra -= 8;
  if (findings.some((x) => x.ruleId === 'robots-disallow-all')) infra -= 25;
  infra = Math.max(0, infra);

  const total = Math.max(1, pagesCrawled);
  const criticalUrls = new Set();
  const warningUrls = new Set();
  const ruleCounts = new Map();
  for (const x of findings) {
    ruleCounts.set(x.ruleId, (ruleCounts.get(x.ruleId) || 0) + 1);
    if (!x.url) continue;
    if (x.severity === 'CRITICAL') criticalUrls.add(x.url);
    else if (x.severity === 'WARNING') warningUrls.add(x.url);
  }

  let page = 60 - Math.round((criticalUrls.size / total) * 60 + (warningUrls.size / total) * 30);

  let penalty = 0;
  for (const count of ruleCounts.values()) penalty += Math.min(10, 3 + Math.log2(count) * 2);
  penalty = Math.min(25, penalty);
  page = Math.max(10, page - Math.round(penalty * 0.4));

  return Math.max(15, Math.min(100, Math.round(infra + page)));
}
