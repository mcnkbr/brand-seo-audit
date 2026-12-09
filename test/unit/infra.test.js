import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createStore } from '../../src/core/store.js';
import { withLock } from '../../src/lib/lock.js';
import { BlockedHostError, createFetcher, isPrivateIp } from '../../src/lib/safe-fetch.js';
import { createFakeSite } from '../../tests-support/fake-site.js';

const tmp = () => mkdtemp(join(tmpdir(), 'brand-audit-'));

test('isPrivateIp', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', '::ffff:10.0.0.1', 'garbage']) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700::1111']) assert.equal(isPrivateIp(ip), false, ip);
});

test('fetcher blocks private IPs, private DNS results and bad protocols', async () => {
  const site = createFakeSite({ '/': 'ok' });
  const f = createFetcher({ fetchFn: site.fetchFn, lookup: site.lookup });
  await assert.rejects(f.request('http://127.0.0.1/'), BlockedHostError);
  await assert.rejects(f.request('http://169.254.169.254/latest/meta-data'), BlockedHostError);
  await assert.rejects(f.request('file:///etc/passwd'), BlockedHostError);
  const internal = createFetcher({ fetchFn: site.fetchFn, lookup: async () => [{ address: '10.0.0.5', family: 4 }] });
  await assert.rejects(internal.request('https://intranet.example.com/'), /private network/);
  assert.equal(site.hits.length, 0);
});

test('fetcher re-checks every redirect hop and records the chain', async () => {
  const site = createFakeSite({
    '/a': { status: 301, headers: { location: '/b' } },
    '/b': 'final',
    '/evil': { status: 302, headers: { location: 'http://127.0.0.1/admin' } },
  });
  const f = createFetcher({ fetchFn: site.fetchFn, lookup: site.lookup });
  const res = await f.request('https://example.com/a');
  assert.equal(res.body, 'final');
  assert.deepEqual(res.redirects, [{ url: 'https://example.com/a', statusCode: 301, location: 'https://example.com/b' }]);
  await assert.rejects(f.request('https://example.com/evil'), BlockedHostError);
});

test('fetcher stops redirect loops', async () => {
  const site = createFakeSite({ '/l': { status: 302, headers: { location: '/l' } } });
  const f = createFetcher({ fetchFn: site.fetchFn, lookup: site.lookup, maxRedirects: 2 });
  const res = await f.request('https://example.com/l');
  assert.equal(res.status, 302);
  assert.equal(res.redirects.length, 2);
});

test('fetcher spaces requests by the minimum delay', async () => {
  const site = createFakeSite({ '/': 'ok' });
  let clock = 0;
  const waits = [];
  const f = createFetcher({
    fetchFn: site.fetchFn, lookup: site.lookup, minDelayMs: 100, now: () => clock,
    sleep: async (ms) => { waits.push(ms); clock += ms; },
  });
  await Promise.all([f.request('https://example.com/'), f.request('https://example.com/'), f.request('https://example.com/')]);
  assert.deepEqual(waits, [100, 100]);
  assert.equal(clock, 200);
});

test('store saves runs by domain, lists newest first, resolves latest, rejects bad ids', async () => {
  const dir = await tmp();
  try {
    const store = createStore(dir);
    const a = await store.saveRun('a.com', { startedAt: '2026-01-01T10:00:00.000Z', score: 50 });
    const a2 = await store.saveRun('a.com', { startedAt: '2026-01-01T10:00:00.000Z', score: 60 });
    const b = await store.saveRun('a.com', { startedAt: '2026-02-01T10:00:00.000Z', score: 70 });
    assert.equal(a.id, 'run-20260101T100000Z');
    assert.equal(a2.id, 'run-20260101T100000Z-2');
    assert.deepEqual((await store.listRuns('a.com')).map((r) => r.score), [70, 60, 50]);
    assert.equal((await store.getRun('a.com')).id, b.id);
    assert.equal((await store.getRun('a.com', a.id)).score, 50);
    assert.deepEqual(await store.listRuns('none.com'), []);
    await assert.rejects(store.getRun('none.com'), /no saved runs/);
    await assert.rejects(store.getRun('a.com', '../../etc/passwd'), /invalid run id/);
    await assert.rejects(store.getRun('a.com', 'run-20200101T000000Z'), /not found/);
    assert.match(await readFile(join(dir, 'a.com', `${a.id}.json`), 'utf8'), /"score": 50/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('lock: second holder is refused, stale lock from a dead pid is replaced', async () => {
  const dir = await tmp();
  try {
    const file = join(dir, 'lock');
    await withLock(file, async () => {
      await assert.rejects(withLock(file, async () => {}), /another run is using this folder/);
    });
    await writeFile(file, '999999');
    assert.equal(await withLock(file, async () => 'ok', { isAlive: () => false }), 'ok');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
