/** Ready-to-paste templates for the site-level files the audit found missing. */
export function generateFixes({ domain, hasRobotsTxt, hasLlmsTxt }) {
  return {
    robotsTxt: hasRobotsTxt ? undefined : `User-agent: *\nAllow: /\nSitemap: https://${domain}/sitemap.xml\n`,
    llmsTxt: hasLlmsTxt ? undefined
      : `# ${domain}\n> ${domain} official information and AI documentation summary.\n\n## Core Pages\n- [Homepage](https://${domain}/)\n- [Sitemap](https://${domain}/sitemap.xml)\n`,
    jsonLd: JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: domain, url: `https://${domain}` }, null, 2),
  };
}
