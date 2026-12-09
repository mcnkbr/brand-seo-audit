import { STATIC_ASSET_EXT_RE } from '../constants.js';
import { isInternalHost } from './domains.js';

/** Attribute value of one tag; handles double-quoted, single-quoted and unquoted values. */
export function getAttr(tag, name) {
  const m = tag.match(new RegExp(`[\\s/"']${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i'));
  const v = m ? (m[1] ?? m[2] ?? m[3]) : undefined;
  return v === undefined ? undefined : v.trim();
}

export function extractTitle(html) {
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return m ? m[1].trim() : undefined;
}

export function extractMetaContent(html, attr, value) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    if (getAttr(tag, attr)?.toLowerCase() === value.toLowerCase()) {
      const content = getAttr(tag, 'content');
      if (content !== undefined) return content;
    }
  }
  return undefined;
}

export function extractCanonicalUrl(html) {
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    if (getAttr(tag, 'rel')?.toLowerCase() === 'canonical') {
      const href = getAttr(tag, 'href');
      if (href !== undefined) return href;
    }
  }
  return undefined;
}

export function countH1(html) {
  return (html.match(/<h1[\s>]/gi) || []).length;
}

export const hasViewport = (html) => (html.match(/<meta\b[^>]*>/gi) || []).some((t) => getAttr(t, 'name')?.toLowerCase() === 'viewport');

/** Comparable form of a URL: no hash, no trailing slash, lowercase host. */
export function normalizeComparableUrl(raw, base) {
  try {
    const u = new URL(raw, base);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
    u.hash = '';
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '') || '/'}${u.search}`;
  } catch {
    return undefined;
  }
}

/** Internal, crawlable page URL (origin + path) or undefined. */
export function toCrawlUrl(raw, base, domain) {
  try {
    if (/^(mailto:|tel:|javascript:)/i.test(raw.trim())) return undefined;
    const u = new URL(raw, base);
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !isInternalHost(u.hostname, domain)) return undefined;
    if (STATIC_ASSET_EXT_RE.test(u.pathname)) return undefined;
    return u.origin + u.pathname;
  } catch {
    return undefined;
  }
}

export function extractInternalLinks(html, pageUrl, domain) {
  const out = [];
  for (const tag of html.match(/<a\b[^>]*>/gi) || []) {
    const href = getAttr(tag, 'href');
    if (!href || href.startsWith('#')) continue;
    const url = toCrawlUrl(href, pageUrl, domain);
    if (url) out.push(url);
  }
  return out;
}

export function extractAssetUrls(html, pageUrl) {
  const assets = [];
  const add = (raw, type) => {
    try {
      const u = new URL(raw.trim(), pageUrl);
      if (u.protocol === 'https:' || u.protocol === 'http:') assets.push({ url: u.href, type });
    } catch { /* malformed URL */ }
  };
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    if (getAttr(tag, 'rel')?.toLowerCase() === 'stylesheet') {
      const href = getAttr(tag, 'href');
      if (href) add(href, 'css');
    }
  }
  for (const tag of html.match(/<script\b[^>]*>/gi) || []) {
    const src = getAttr(tag, 'src');
    if (src) add(src, 'js');
  }
  return assets;
}
