import { parseArgs } from 'node:util';
import {
  CATEGORIES, COMMANDS, DEFAULT_CONCURRENCY, DEFAULT_MAX_PAGES, DEFAULT_RATE_PER_SEC,
  HARD_MAX_PAGES, MAX_CONCURRENCY, MIN_MAX_PAGES, SEVERITIES,
} from '../constants.js';
import { isValidDomain, normalizeDomain } from '../core/domains.js';

function int(name, v, min, max = Infinity) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`--${name} must be an integer ${max === Infinity ? `>= ${min}` : `between ${min} and ${max}`} (got ${v})`);
  }
  return n;
}

const oneOf = (name, v, allowed) => {
  if (v === undefined) return undefined;
  const up = String(v).toUpperCase();
  if (!allowed.includes(up)) throw new Error(`--${name} must be one of ${allowed.join(', ')} (got ${v})`);
  return up;
};

export function parseOptions(argv = process.argv.slice(2), env = process.env) {
  const { values: v, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      domain: { type: 'string' },
      'max-pages': { type: 'string', default: String(DEFAULT_MAX_PAGES) },
      concurrency: { type: 'string', default: String(DEFAULT_CONCURRENCY) },
      rate: { type: 'string', default: String(DEFAULT_RATE_PER_SEC) },
      pagespeed: { type: 'boolean', default: false },
      id: { type: 'string', default: 'latest' },
      severity: { type: 'string' },
      category: { type: 'string' },
      fixes: { type: 'boolean', default: false },
      top: { type: 'string', default: '25' },
      format: { type: 'string', default: 'table' },
      output: { type: 'string' },
      dir: { type: 'string' },
      timeout: { type: 'string', default: '8' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  const cmd = v.help ? 'help' : positionals[0] || 'run';
  if (cmd === 'help') return { cmd };
  if (!COMMANDS.includes(cmd)) throw new Error(`Unknown command: ${cmd} (use ${COMMANDS.join(' | ')})`);

  if (!v.domain) throw new Error('--domain is required (e.g. --domain example.com)');
  const domain = normalizeDomain(v.domain);
  if (!isValidDomain(domain)) throw new Error(`--domain is not a valid domain: ${v.domain}`);

  if (!['table', 'json', 'csv'].includes(v.format)) throw new Error(`--format must be table, json or csv (got ${v.format})`);
  if (v.output && v.format === 'table') throw new Error('--output needs --format json or --format csv');

  return {
    cmd,
    domain,
    maxPages: int('max-pages', v['max-pages'], MIN_MAX_PAGES, HARD_MAX_PAGES),
    concurrency: int('concurrency', v.concurrency, 2, MAX_CONCURRENCY),
    rate: int('rate', v.rate, 1),
    pagespeed: v.pagespeed,
    id: v.id,
    severity: oneOf('severity', v.severity, SEVERITIES),
    category: oneOf('category', v.category, CATEGORIES),
    fixes: v.fixes,
    top: int('top', v.top, 1),
    format: v.format,
    output: v.output,
    dir: v.dir || env.AUDIT_DIR || '.audit',
    timeout: int('timeout', v.timeout, 1),
  };
}
