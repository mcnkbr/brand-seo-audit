import { SEVERITIES } from '../constants.js';

const pad = (s, w, right) => (right ? String(s).padStart(w) : String(s).padEnd(w));

export function formatTable(headers, rows, rightCols = []) {
  const all = [headers, ...rows.map((r) => r.map((c) => (c == null ? '-' : String(c))))];
  const widths = headers.map((_, i) => Math.max(...all.map((r) => r[i].length)));
  const line = (r) => r.map((c, i) => pad(c, widths[i], rightCols.includes(i))).join('  ').trimEnd();
  return [line(all[0]), widths.map((w) => '-'.repeat(w)).join('  '), ...all.slice(1).map(line)].join('\n');
}

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export const countBySeverity = (findings) =>
  Object.fromEntries(SEVERITIES.map((s) => [s, findings.filter((x) => x.severity === s).length]));

export function summaryText(run) {
  const c = countBySeverity(run.findings);
  const s = run.summary;
  const yes = (b) => (b ? 'yes' : 'no');
  return [
    `${run.domain}  score ${run.score}/100  (${run.id})`,
    `pages crawled ${run.pagesCrawled} of ${run.pagesDiscovered} discovered, ${run.issuesCount} findings: ` +
      `${c.CRITICAL} critical, ${c.WARNING} warning, ${c.INFO} info`,
    `https ${yes(s.sslActive)}  robots.txt ${yes(s.hasRobotsTxt)}  sitemap.xml ${yes(s.hasSitemap)}  llms.txt ${yes(s.hasLlmsTxt)}  ` +
      `home ${s.responseTimeMs}ms` +
      (s.pageSpeed ? `  pagespeed ${s.pageSpeed.performanceScore}/100` : ''),
  ].join('\n');
}

export const findingsTable = (list) => formatTable(
  ['id', 'severity', 'category', 'rule', 'where', 'title'],
  list.map((x) => [x.id, x.severity, x.category, x.ruleId, x.url ? clip(x.url, 50) : '-', clip(x.title, 60)]),
);

export const runsTable = (runs) => formatTable(
  ['id', 'started', 'score', 'pages', 'findings'],
  runs.map((r) => [r.id, r.startedAt, r.score, r.pagesCrawled, r.issuesCount]),
  [2, 3, 4],
);

export function fixesText(fixes) {
  const part = (name, body) => (body ? `--- ${name} ---\n${body.trimEnd()}\n` : '');
  return [part('robots.txt', fixes.robotsTxt), part('llms.txt', fixes.llmsTxt), part('JSON-LD (WebSite)', fixes.jsonLd)].filter(Boolean).join('\n');
}
