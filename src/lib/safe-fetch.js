import dns from 'node:dns/promises';
import net from 'node:net';
import { USER_AGENT } from '../constants.js';

const MAX_BODY_BYTES = 1024 * 1024;
const MAX_SIZE_PROBE_BYTES = 5 * 1024 * 1024;

export class BlockedHostError extends Error {
  constructor(host, why) {
    super(`${host}: ${why}`);
    this.name = 'BlockedHostError';
  }
}

export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === '::1' || l === '::') return true;
    if (l.startsWith('::ffff:')) return isPrivateIp(l.slice(7));
    return /^f[cd]/.test(l) || /^fe[89ab]/.test(l);
  }
  return true;
}

async function readLimited(res, maxBytes, keep) {
  const reader = res.body?.getReader();
  if (!reader) return { text: '', bytes: 0 };
  const chunks = [];
  let bytes = 0;
  while (bytes < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (keep) chunks.push(value);
  }
  await reader.cancel().catch(() => undefined);
  return { text: keep ? Buffer.concat(chunks).toString('utf8') : '', bytes };
}

/**
 * HTTP client for crawling. Every hop (including redirects) is checked against private networks (SSRF),
 * redirects are followed by hand so the chain can be reported, and request starts are spaced out to
 * respect the rate limit. fetch, dns, sleep and clock are injectable for tests.
 */
export function createFetcher({
  fetchFn = globalThis.fetch,
  lookup = dns.lookup,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  now = Date.now,
  userAgent = USER_AGENT,
  minDelayMs = 0,
  timeoutMs = 8000,
  maxRedirects = 5,
} = {}) {
  let delay = minDelayMs;
  let nextSlot = 0;
  const hostOk = new Map();

  async function throttle() {
    const slot = Math.max(now(), nextSlot);
    nextSlot = slot + delay;
    const wait = slot - now();
    if (wait > 0) await sleep(wait);
  }

  async function assertPublicHost(hostname) {
    if (!hostOk.has(hostname)) {
      hostOk.set(hostname, (async () => {
        if (net.isIP(hostname)) {
          if (isPrivateIp(hostname)) throw new BlockedHostError(hostname, 'private IP addresses are not allowed');
          return;
        }
        const addrs = await lookup(hostname, { all: true });
        if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new BlockedHostError(hostname, 'host resolves to a private network');
      })());
    }
    return hostOk.get(hostname);
  }

  /**
   * mode: 'text' reads up to 1 MB of body, 'size' only counts bytes, 'none' ignores the body.
   * Resolves { status, headers, url, redirects: [{url, statusCode, location}], body, bytes }.
   */
  async function request(url, { method = 'GET', mode = 'text', timeout = timeoutMs, headers = {} } = {}) {
    const signal = AbortSignal.timeout(timeout);
    const redirects = [];
    let current = url;
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const u = new URL(current);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new BlockedHostError(u.host, 'invalid protocol');
      await assertPublicHost(u.hostname);
      await throttle();
      const res = await fetchFn(current, {
        method,
        redirect: 'manual',
        signal,
        headers: { 'User-Agent': userAgent, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', ...headers },
      });
      const location = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location && hop < maxRedirects) {
        await res.body?.cancel().catch(() => undefined);
        const next = new URL(location, current).href;
        redirects.push({ url: current, statusCode: res.status, location: next });
        current = next;
        continue;
      }
      let body = '';
      let bytes = 0;
      if (method !== 'HEAD' && mode !== 'none') {
        ({ text: body, bytes } = await readLimited(res, mode === 'size' ? MAX_SIZE_PROBE_BYTES : MAX_BODY_BYTES, mode === 'text'));
      } else {
        await res.body?.cancel().catch(() => undefined);
      }
      return { status: res.status, headers: res.headers, url: current, redirects, body, bytes };
    }
    throw new Error(`too many redirects while fetching ${url}`);
  }

  return {
    request,
    setMinDelay(ms) { delay = Math.max(delay, ms); },
  };
}
