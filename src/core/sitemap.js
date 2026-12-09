export const sitemapLocs = (xml) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
export const isSitemapIndex = (xml) => /<sitemapindex[\s>]/i.test(xml);
