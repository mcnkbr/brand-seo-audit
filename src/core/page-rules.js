import {
  META_DESC_MAX_LENGTH, META_DESC_MIN_LENGTH, REQUIRED_OG_TAGS, TITLE_MAX_LENGTH, TITLE_MIN_LENGTH,
} from '../constants.js';
import {
  countH1, extractAssetUrls, extractCanonicalUrl, extractInternalLinks, extractMetaContent,
  extractTitle, hasViewport, normalizeComparableUrl,
} from './html.js';

const f = (category, severity, ruleId, title, message, recommendation, url) =>
  ({ category, severity, ruleId, title, message, recommendation, url });

/**
 * Runs every per-page rule on one HTML document. Pure: no network, no clock.
 * seenTitles (title -> first url) is shared across pages to spot duplicates.
 * Returns the findings plus the internal links and CSS/JS assets found on the page.
 */
export function analyzePage({ html, pageUrl, isHomepage, seenTitles, domain }) {
  const findings = [];

  const title = extractTitle(html);
  if (!title) {
    findings.push(f('TECHNICAL_SEO', isHomepage ? 'CRITICAL' : 'WARNING',
      isHomepage ? 'missing-title' : 'subpage-missing-title',
      isHomepage ? 'Homepage <title> Tag Missing' : 'Subpage <title> Tag Missing',
      isHomepage ? 'No <title> tag found on the homepage HTML source.' : `No <title> tag found on ${pageUrl}.`,
      'Define a descriptive title tag between 50-60 characters for every page.', pageUrl));
  } else {
    if (title.length > TITLE_MAX_LENGTH) {
      findings.push(f('TECHNICAL_SEO', 'WARNING', 'title-too-long', `Title Too Long (${title.length} Characters)`,
        `Current title (${title.length} chars): "${title}". Titles over ${TITLE_MAX_LENGTH} characters risk truncation in search results.`,
        `Shorten your page title to ${TITLE_MAX_LENGTH} characters or fewer while keeping primary keywords near the start.`, pageUrl));
    } else if (title.length < TITLE_MIN_LENGTH) {
      findings.push(f('TECHNICAL_SEO', 'WARNING', 'suboptimal-title-length', `Suboptimal Page Title Length (${title.length} Characters)`,
        `Current title: "${title}". Google SERPs recommend 30-60 characters.`,
        'Optimize your page title to stay within 30-60 characters and include primary keywords.', pageUrl));
    }
    if (!isHomepage) {
      const key = title.toLowerCase();
      if (seenTitles.has(key)) {
        findings.push(f('TECHNICAL_SEO', 'WARNING', 'duplicate-title', 'Duplicate Page Title',
          `Page ${pageUrl} has identical title ("${title}") with ${seenTitles.get(key)}.`,
          'Assign a unique, descriptive <title> to every subpage.', pageUrl));
      } else {
        seenTitles.set(key, pageUrl);
      }
    }
  }

  const desc = extractMetaContent(html, 'name', 'description');
  if (!desc) {
    findings.push(f('TECHNICAL_SEO', 'WARNING', 'missing-meta-description', 'Meta Description Tag Missing',
      'No meta description tag found to serve as search result snippet.',
      'Add an actionable meta description between 120-160 characters with clear call-to-action.', pageUrl));
  } else if (desc.length > META_DESC_MAX_LENGTH) {
    findings.push(f('TECHNICAL_SEO', 'WARNING', 'meta-description-too-long', `Meta Description Too Long (${desc.length} Characters)`,
      `Current meta description (${desc.length} chars): "${desc}". Exceeds the ${META_DESC_MAX_LENGTH}-character limit and risks SERP truncation.`,
      `Trim this meta description to 120-${META_DESC_MAX_LENGTH} characters so the full message displays in search results.`, pageUrl));
  } else if (desc.length < META_DESC_MIN_LENGTH) {
    findings.push(f('TECHNICAL_SEO', 'WARNING', 'meta-description-too-short', `Meta Description Too Short (${desc.length} Characters)`,
      `Current meta description (${desc.length} chars): "${desc}". Recommended length is 120-${META_DESC_MAX_LENGTH} characters.`,
      'Expand this meta description to 120-155 characters with compelling value propositions and target keywords.', pageUrl));
  }

  const canonical = extractCanonicalUrl(html);
  if (!canonical) {
    findings.push(f('INDEXING', 'WARNING', 'missing-canonical', 'Canonical Link Tag Missing',
      "rel='canonical' link tag is not defined, which risks duplicate content indexing.",
      'Add a canonical URL tag pointing to the authoritative URL of the page.', pageUrl));
  }

  const robots = extractMetaContent(html, 'name', 'robots');
  if (robots && robots.toLowerCase().includes('noindex')) {
    findings.push(f('INDEXING', 'CRITICAL', 'noindex-detected', "Critical: Page Contains 'noindex' Directive",
      `${pageUrl} contains a 'noindex' directive, blocking search engines from indexing the page.`,
      "Remove the 'noindex' meta tag on production to allow search engine indexing.", pageUrl));
  }

  if (isHomepage) {
    const h1 = countH1(html);
    if (h1 === 0) {
      findings.push(f('CONTENT_STRUCTURE', 'WARNING', 'missing-h1', 'Missing H1 Heading on Page',
        'No <h1> heading tag found to describe the primary topic of the page.',
        'Add exactly one descriptive <h1> tag highlighting your primary topic.', pageUrl));
    } else if (h1 > 1) {
      findings.push(f('CONTENT_STRUCTURE', 'INFO', 'multiple-h1', `Multiple H1 Headings Detected (${h1} Found)`,
        'Multiple <h1> tags found on the page.',
        'Maintain a single semantic <h1> for primary topic hierarchy and use <h2>/<h3> for subtopics.', pageUrl));
    }
    if (!hasViewport(html)) {
      findings.push(f('TECHNICAL_SEO', 'CRITICAL', 'missing-viewport', 'Mobile Viewport Meta Tag Not Configured',
        'The page lacks a viewport meta tag required for mobile responsiveness.',
        'Add <meta name="viewport" content="width=device-width, initial-scale=1.0"> in the <head>.', pageUrl));
    }
  }

  const og = Object.fromEntries(REQUIRED_OG_TAGS.map((t) => [t, extractMetaContent(html, 'property', t)]));
  const present = REQUIRED_OG_TAGS.filter((t) => og[t]);
  const missing = REQUIRED_OG_TAGS.filter((t) => !og[t]);
  if (present.length === 0) {
    findings.push(f('TECHNICAL_SEO', 'INFO', 'missing-opengraph', 'OpenGraph Social Preview Tags Missing',
      'Social preview tags (og:title, og:description, og:image, og:url) are missing, resulting in bare links on social media.',
      'Add og:title, og:description, og:image, and og:url tags for rich social sharing cards.', pageUrl));
  } else if (missing.length > 0) {
    findings.push(f('TECHNICAL_SEO', 'INFO', 'opengraph-tags-incomplete', `Open Graph Tags Incomplete (${missing.length} Missing)`,
      `Missing Open Graph tag(s): ${missing.join(', ')}. Present tag(s): ${present.map((t) => `${t}="${og[t]}"`).join(', ')}.`,
      `Add the missing ${missing.join(', ')} meta tag(s) to the <head> section alongside your existing Open Graph tags.`, pageUrl));
  }

  if (og['og:url'] && canonical) {
    const a = normalizeComparableUrl(og['og:url'], pageUrl);
    const b = normalizeComparableUrl(canonical, pageUrl);
    if (a && b && a !== b) {
      findings.push(f('TECHNICAL_SEO', 'WARNING', 'og-url-canonical-mismatch', 'Open Graph URL Not Matching Canonical',
        `og:url is "${og['og:url']}" while rel="canonical" is "${canonical}".`,
        `Update og:url from "${og['og:url']}" to "${canonical}" (or update rel="canonical" if "${og['og:url']}" is the authoritative URL).`, pageUrl));
    }
  }

  return { findings, links: extractInternalLinks(html, pageUrl, domain), assets: extractAssetUrls(html, pageUrl) };
}

export { f as makeFinding };
