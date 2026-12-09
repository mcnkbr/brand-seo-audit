import { auditSite } from '../core/crawler.js';
import { findingsCsvRows } from '../core/export.js';
import { fixesText, findingsTable, summaryText } from '../core/report.js';
import { emit } from './output.js';

export function renderRun(ctx, run) {
  const { top, fixes } = ctx.opts;
  const shown = run.findings.slice(0, top);
  const more = run.findings.length - shown.length;
  return [
    summaryText(run),
    '',
    run.findings.length ? findingsTable(shown) : 'No findings.',
    more > 0 ? `\n... and ${more} more (use \`findings\` to filter, or --format json)` : '',
    fixes ? `\n${fixesText(run.summary.generatedFixes)}` : '',
  ].join('\n').trimEnd();
}

export async function reportRun(ctx, run) {
  await emit(ctx, { data: run, text: renderRun(ctx, run), csvRows: findingsCsvRows(run.findings) });
}

/** Crawl the site, score it and save the run as JSON. */
export async function run(ctx) {
  const { domain, maxPages, concurrency, rate, pagespeed, timeout } = ctx.opts;
  ctx.log(`Auditing ${domain} (up to ${maxPages} pages)...`);
  const startedAt = ctx.now().toISOString();
  const result = await auditSite(domain, {
    maxPages, concurrency, rate, pagespeed, pagespeedKey: ctx.env.PAGESPEED_API_KEY, timeoutMs: timeout * 1000,
  }, ctx.crawlerDeps);
  const saved = await ctx.store.withLock(() => ctx.store.saveRun(domain, {
    status: 'COMPLETED', startedAt, completedAt: ctx.now().toISOString(), ...result,
  }));
  ctx.log(`Saved ${saved.id} in ${ctx.store.dir}`);
  await reportRun(ctx, saved);
  return saved;
}
