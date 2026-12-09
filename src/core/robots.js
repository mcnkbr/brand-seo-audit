/** Reads the rules that apply to our crawler ("*" group) out of a robots.txt. */
export function parseRobots(text) {
  const disallow = [];
  const allow = [];
  const sitemaps = [];
  let crawlDelay;
  let inStarGroup = false;
  let sawRule = false;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === 'sitemap') { sitemaps.push(val); continue; }
    if (key === 'user-agent') {
      // consecutive user-agent lines share one group; a user-agent after rules starts a new group
      if (sawRule) { inStarGroup = false; sawRule = false; }
      if (val === '*') inStarGroup = true;
      continue;
    }
    sawRule = true;
    if (!inStarGroup) continue;
    if (key === 'disallow' && val) disallow.push(val);
    else if (key === 'allow' && val) allow.push(val);
    else if (key === 'crawl-delay' && /^\d+(\.\d+)?$/.test(val)) crawlDelay = Number(val);
  }

  return {
    disallow, allow, sitemaps, crawlDelay,
    disallowAll: disallow.includes('/') && !allow.includes('/'),
    hasSitemapDirective: sitemaps.length > 0,
  };
}

/** Longest matching rule wins, allow beats disallow on a tie (same as Google). */
export function isPathAllowed(robots, pathname) {
  const longest = (rules) => rules.filter((r) => matches(r, pathname)).reduce((n, r) => Math.max(n, r.length), -1);
  const d = longest(robots.disallow);
  return d < 0 || longest(robots.allow) >= d;
}

function matches(rule, path) {
  const anchored = rule.endsWith('$');
  const re = new RegExp(`^${(anchored ? rule.slice(0, -1) : rule).split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}${anchored ? '$' : ''}`);
  return re.test(path);
}
