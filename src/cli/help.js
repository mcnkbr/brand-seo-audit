export const HELP = `brand-audit - crawl a site and audit indexing, technical SEO, content structure and AI readability

Usage:
  brand-audit <command> --domain example.com [options]

Commands:
  run        crawl the site, score it and save the run (default)
  list       list the saved runs for a domain
  show       summary of a saved run (--fixes prints the generated robots.txt, llms.txt and JSON-LD)
  findings   findings of a saved run, filterable

Options:
  --domain <d>             site to audit (required)
  --max-pages <n>          pages to crawl, 1-300 (default 150)
  --concurrency <n>        parallel requests, 2-8 (default 6)
  --rate <n>               max requests per second (default 6)
  --pagespeed              also query Google PageSpeed Insights (PAGESPEED_API_KEY optional)
  --id <runId|latest>      saved run for show/findings (default latest)
  --severity <s>           findings filter: CRITICAL | WARNING | INFO
  --category <c>           findings filter: INDEXING | TECHNICAL_SEO | CONTENT_STRUCTURE | AI_READABILITY
  --fixes                  show: print generated fix templates
  --top <n>                rows shown in tables (default 25)
  --format <f>             table | json | csv (default table)
  --output <file>          write json/csv to a file
  --dir <path>             where runs are stored (default ./.audit, or AUDIT_DIR)
  --timeout <s>            per-request timeout in seconds (default 8)
  -h, --help               show this help

Only public hosts are crawled. robots.txt Disallow rules for "*" are honoured.
`;
