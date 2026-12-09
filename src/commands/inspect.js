import { findingsCsvRows } from '../core/export.js';
import { findingsTable, runsTable } from '../core/report.js';
import { emit } from './output.js';
import { reportRun } from './run.js';

export async function list(ctx) {
  const runs = await ctx.store.listRuns(ctx.opts.domain);
  const slim = runs.map(({ findings: _f, summary: _s, ...rest }) => rest);
  await emit(ctx, {
    data: slim,
    text: runs.length ? runsTable(runs) : `No saved runs for ${ctx.opts.domain}.`,
    csvRows: slim,
  });
  return slim;
}

export async function show(ctx) {
  const run = await ctx.store.getRun(ctx.opts.domain, ctx.opts.id);
  await reportRun(ctx, run);
  return run;
}

export async function findings(ctx) {
  const { domain, id, severity, category, top } = ctx.opts;
  const run = await ctx.store.getRun(domain, id);
  const all = run.findings.filter((x) => (!severity || x.severity === severity) && (!category || x.category === category));
  const shown = all.slice(0, top);
  const text = all.length
    ? `${findingsTable(shown)}${all.length > shown.length ? `\n\n... and ${all.length - shown.length} more (raise --top or use --format json)` : ''}`
    : 'No findings match.';
  await emit(ctx, { data: all, text, csvRows: findingsCsvRows(all) });
  return all;
}
