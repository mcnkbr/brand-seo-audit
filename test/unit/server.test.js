import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createStore } from '../../src/core/store.js';
import { createApp } from '../../src/server/app.js';
import { sanitizeArgs, tokenize } from '../../src/server/shell.js';
import { createFakeSite, goodPage } from '../../tests-support/fake-site.js';

test('console tokenizer handles quotes and sanitizer blocks path flags', () => {
  assert.deepEqual(tokenize('run --domain "example.com"  --max-pages 5'), ['run', '--domain', 'example.com', '--max-pages', '5']);
  assert.throws(() => tokenize('run "oops'), /unterminated/);
  assert.deepEqual(sanitizeArgs(['brand-audit', 'list']), ['list']);
  assert.deepEqual(sanitizeArgs(['node', 'bin/audit.js', 'list']), ['list']);
  assert.throws(() => sanitizeArgs(['run', '--output', 'x.json']), /not available/);
  assert.throws(() => sanitizeArgs(['run', '--dir=/etc']), /not available/);
});

test('dashboard server: audit job, runs API, security guards', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'brand-audit-ui-'));
  const site = createFakeSite({ '/': goodPage(), '/robots.txt': 'User-agent: *\nAllow: /\n' });
  const store = createStore(dir);
  const server = createApp({ store, crawlerDeps: { fetchFn: site.fetchFn, lookup: site.lookup, sleep: async () => {} } });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = server.address();

  const call = (path, { method = 'GET', body, headers = {} } = {}) => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });

  try {
    const page = await call('/');
    assert.equal(page.status, 200);
    assert.match(page.text, /Brand SEO Audit/);
    assert.match(page.headers['content-security-policy'], /default-src 'self'/);
    assert.equal((await call('/app.js')).status, 200);
    assert.equal((await call('/../package.json')).status, 404);

    assert.equal((await call('/api/health', { headers: { host: 'evil.example' } })).status, 403);
    assert.equal((await call('/api/jobs', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: undefined })).status, 415);
    assert.equal((await call('/api/runs?domain=../etc')).status, 400);
    assert.equal((await call('/api/jobs', { method: 'POST', body: { line: 'run --domain example.com --output x.json' } })).status, 400);

    const started = JSON.parse((await call('/api/jobs', { method: 'POST', body: { line: 'run --domain example.com --max-pages 5' } })).text);
    let job;
    for (let i = 0; i < 100; i++) {
      job = JSON.parse((await call(`/api/jobs/${started.id}`)).text);
      if (job.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.equal(job.status, 'done');
    assert.match(job.runId, /^run-/);
    assert.ok(job.lines.some((l) => /score \d+\/100/.test(l.text)));

    const domains = JSON.parse((await call('/api/domains')).text);
    assert.equal(domains[0].domain, 'example.com');
    assert.equal(domains[0].latest.id, job.runId);
    const run = JSON.parse((await call('/api/run?domain=example.com')).text);
    assert.equal(run.id, job.runId);
    assert.ok(Array.isArray(run.findings));

    const bad = JSON.parse((await call('/api/jobs', { method: 'POST', body: { line: 'run' } })).text);
    let failed;
    for (let i = 0; i < 100; i++) {
      failed = JSON.parse((await call(`/api/jobs/${bad.id}`)).text);
      if (failed.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.equal(failed.status, 'error');
    assert.match(failed.lines.at(-1).text, /--domain is required/);
  } finally {
    await new Promise((ok) => server.close(ok));
    await rm(dir, { recursive: true, force: true });
  }
});
