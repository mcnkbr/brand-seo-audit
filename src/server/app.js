import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { isValidDomain, normalizeDomain } from '../core/domains.js';
import { createJobs } from './jobs.js';
import { sanitizeArgs, tokenize } from './shell.js';

const UI_DIR = new URL('../ui/', import.meta.url);
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml'],
};
const MAX_BODY = 16 * 1024;
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const SECURITY_HEADERS = {
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return reject(new HttpError(415, 'content-type must be application/json'));
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new HttpError(413, 'request body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new HttpError(400, 'invalid JSON')); }
    });
    req.on('error', reject);
  });
}

const slim = ({ findings: _f, summary: _s, ...rest }) => rest;

/**
 * Local dashboard server. Plain node:http, no dependencies. Loopback-only by default; when bound to
 * loopback it also rejects foreign Host headers (DNS rebinding) and non-JSON POSTs (CSRF).
 */
export function createApp({ store, env = process.env, crawlerDeps = {}, host = '127.0.0.1' }) {
  const jobs = createJobs({ store, env, crawlerDeps });
  const loopbackOnly = LOOPBACK.has(host) || host === '::1';

  function domainParam(url) {
    const domain = normalizeDomain(url.searchParams.get('domain') ?? '');
    if (!isValidDomain(domain)) throw new HttpError(400, 'invalid domain');
    return domain;
  }

  async function api(req, res, url) {
    const send = (status, body) => {
      res.writeHead(status, { ...SECURITY_HEADERS, 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(body));
    };
    const { pathname } = url;

    if (req.method === 'GET' && pathname === '/api/health') return send(200, { ok: true, dir: store.dir });

    if (req.method === 'GET' && pathname === '/api/domains') {
      const out = [];
      for (const domain of await store.listDomains()) {
        const runs = await store.listRuns(domain);
        out.push({ domain, runs: runs.length, latest: runs[0] ? slim(runs[0]) : null });
      }
      return send(200, out);
    }

    if (req.method === 'GET' && pathname === '/api/runs') {
      return send(200, (await store.listRuns(domainParam(url))).map(slim));
    }

    if (req.method === 'GET' && pathname === '/api/run') {
      try {
        return send(200, await store.getRun(domainParam(url), url.searchParams.get('id') || 'latest'));
      } catch (e) {
        if (e instanceof HttpError) throw e;
        throw new HttpError(404, e.message);
      }
    }

    if (req.method === 'POST' && pathname === '/api/jobs') {
      const body = await readJson(req);
      let args;
      try {
        args = Array.isArray(body.args) ? body.args.map(String) : tokenize(String(body.line ?? ''));
        args = sanitizeArgs(args);
      } catch (e) {
        throw new HttpError(400, e.message);
      }
      return send(202, jobs.view(jobs.start(args)));
    }

    const m = pathname.match(/^\/api\/jobs\/([0-9a-f-]{36})$/);
    if (req.method === 'GET' && m) {
      const job = jobs.get(m[1]);
      if (!job) throw new HttpError(404, 'job not found');
      return send(200, jobs.view(job, Math.max(0, Number(url.searchParams.get('since')) || 0)));
    }

    throw new HttpError(404, 'not found');
  }

  const server = createServer(async (req, res) => {
    try {
      const hostname = new URL(`http://${req.headers.host ?? ''}`).hostname;
      if (loopbackOnly && !LOOPBACK.has(hostname)) throw new HttpError(403, 'forbidden host');
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      const entry = req.method === 'GET' && STATIC[url.pathname];
      if (!entry) throw new HttpError(404, 'not found');
      const body = await readFile(new URL(entry[0], UI_DIR));
      res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': entry[1] });
      res.end(body);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (res.headersSent) return res.end();
      res.writeHead(status, { ...SECURITY_HEADERS, 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: status === 500 ? 'internal error' : e.message }));
    }
  });
  return server;
}
