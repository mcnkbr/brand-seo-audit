export const COMMANDS = ['run', 'list', 'show', 'findings'];

export const SEVERITIES = ['CRITICAL', 'WARNING', 'INFO'];
export const CATEGORIES = ['INDEXING', 'TECHNICAL_SEO', 'CONTENT_STRUCTURE', 'AI_READABILITY'];

export const DEFAULT_MAX_PAGES = 150;
export const MIN_MAX_PAGES = 1;
export const HARD_MAX_PAGES = 300;
export const DEFAULT_CONCURRENCY = 6;
export const MAX_CONCURRENCY = 8;
export const DEFAULT_RATE_PER_SEC = 6;
export const MAX_ROBOTS_CRAWL_DELAY_SEC = 10;

export const TITLE_MIN_LENGTH = 20;
export const TITLE_MAX_LENGTH = 60;
export const META_DESC_MIN_LENGTH = 70;
export const META_DESC_MAX_LENGTH = 160;
export const CSS_MAX_BYTES = 100 * 1024;
export const JS_MAX_BYTES = 250 * 1024;
export const MAX_ASSETS_CHECKED = 50;
export const MAX_SUB_SITEMAPS = 10;
export const REQUIRED_OG_TAGS = ['og:title', 'og:description', 'og:image', 'og:url'];

export const STATIC_ASSET_EXT_RE = /\.(png|jpe?g|gif|svg|webp|css|js|pdf|xml|ico|woff2?|txt|md|json)$/i;

export const USER_AGENT = 'brand-seo-audit/0.1 (+https://github.com/mcnkbr/brand-seo-audit)';
