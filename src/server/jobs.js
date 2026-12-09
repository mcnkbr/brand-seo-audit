import { randomUUID } from 'node:crypto';
import { parseOptions } from '../cli/options.js';
import { HELP } from '../cli/help.js';
import { findings, list, run, show } from '../commands/index.js';
import { createContext } from '../core/context.js';

const COMMAND_FNS = { run, list, show, findings };
const MAX_JOBS = 50;
const MAX_LINES = 5000;

/**
 * Runs the same commands as the CLI in the background and keeps their output so the browser can
 * poll it. Jobs live in memory only; the saved runs are the durable record.
 */
export function createJobs({ store, env = process.env, crawlerDeps = {} }) {
  const jobs = new Map();

  function start(argv) {
    const job = { id: randomUUID(), argv, status: 'running', lines: [], startedAt: Date.now(), runId: null, domain: null, exitCode: null };
    jobs.set(job.id, job);
    for (const id of [...jobs.keys()].slice(0, Math.max(0, jobs.size - MAX_JOBS))) jobs.delete(id);

    const push = (stream, text) => {
      for (const line of String(text).replace(/\n+$/, '').split('\n')) {
        if (job.lines.length < MAX_LINES) job.lines.push({ stream, text: line });
      }
    };

    (async () => {
      try {
        const opts = parseOptions(argv, env);
        if (opts.cmd === 'help') {
          push('out', HELP);
        } else {
          const base = createContext(opts, { env, crawlerDeps, log: (s) => push('log', s), out: (s) => push('out', s), warn: (s) => push('log', s) });
          const result = await COMMAND_FNS[opts.cmd]({ ...base, store });
          if (opts.cmd === 'run') {
            job.runId = result.id;
            job.domain = result.domain;
          }
        }
        job.status = 'done';
        job.exitCode = 0;
      } catch (e) {
        push('err', `Error: ${e.message}`);
        job.status = 'error';
        job.exitCode = 1;
      } finally {
        job.endedAt = Date.now();
      }
    })();
    return job;
  }

  const view = (job, since = 0) => ({
    id: job.id,
    status: job.status,
    exitCode: job.exitCode,
    runId: job.runId,
    domain: job.domain,
    elapsedMs: (job.endedAt ?? Date.now()) - job.startedAt,
    next: job.lines.length,
    lines: job.lines.slice(since),
  });

  return { start, get: (id) => jobs.get(id), view };
}
