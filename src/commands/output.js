import { toCsv } from '../core/export.js';
import { writeAtomic } from '../lib/fs.js';

/** table -> stdout text, json/csv -> stdout or --output. csvRows is a flat array for CSV. */
export async function emit(ctx, { data, text, csvRows }) {
  const { format, output } = ctx.opts;
  if (format === 'table') return ctx.out(text);
  const body = format === 'json' ? `${JSON.stringify(data, null, 2)}\n` : toCsv(csvRows);
  if (output) {
    await writeAtomic(output, body);
    ctx.log(`Wrote ${output}`);
  } else {
    ctx.out(body);
  }
}
