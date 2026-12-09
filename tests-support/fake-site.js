/**
 * An in-memory website for tests: no sockets, no DNS. `pages` maps a path to a body string, an Error to
 * throw, or { status, headers, body }. Returns { fetchFn, lookup, hits } to inject into the crawler.
 */
export function createFakeSite(pages, { ip = '93.184.216.34' } = {}) {
  const hits = [];
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    hits.push(`${init.method ?? 'GET'} ${u.pathname}`);
    const entry = pages[u.pathname];
    if (entry === undefined) return new Response('not found', { status: 404 });
    if (entry instanceof Error) throw entry;
    const { status = 200, headers = {}, body = '' } = typeof entry === 'string' ? { body: entry } : entry;
    const plain = u.pathname.endsWith('.xml') || u.pathname.endsWith('.txt');
    return new Response(init.method === 'HEAD' ? null : body, {
      status,
      headers: { ...(plain ? {} : { 'content-type': 'text/html' }), ...headers },
    });
  };
  const lookup = async () => [{ address: ip, family: 4 }];
  return { fetchFn, lookup, hits };
}

export const goodPage = ({ title = 'A reasonably descriptive page title', links = [], extra = '' } = {}) => `<!doctype html>
<html><head>
<title>${title}</title>
<meta name="description" content="A good meta description that is comfortably long enough to be useful in search results snippets.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="https://example.com/">
<meta property="og:title" content="t"><meta property="og:description" content="d">
<meta property="og:image" content="https://example.com/i.png"><meta property="og:url" content="https://example.com/">
${extra}
</head><body><h1>Hello</h1>${links.map((l) => `<a href="${l}">x</a>`).join('')}</body></html>`;
