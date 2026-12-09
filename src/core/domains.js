export function normalizeDomain(input) {
  return String(input ?? '').toLowerCase().trim().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');
}

const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,}$/;
export const isValidDomain = (d) => DOMAIN_RE.test(d);

/** True when hostname is the domain itself or its www variant. */
export const isInternalHost = (hostname, domain) => {
  const h = hostname.toLowerCase();
  return h === domain || h === `www.${domain}`;
};
