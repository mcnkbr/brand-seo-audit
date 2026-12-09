const cell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** rows is an array of flat objects with the same keys, returns RFC 4180 CSV text */
export function toCsv(rows) {
  if (!rows.length) return '';
  const keys = Object.keys(rows[0]);
  return [keys, ...rows.map((r) => keys.map((k) => r[k]))].map((line) => line.map(cell).join(',')).join('\r\n') + '\r\n';
}

export const findingsCsvRows = (findings) => findings.map((x) => ({
  id: x.id, severity: x.severity, category: x.category, ruleId: x.ruleId, url: x.url ?? '',
  title: x.title, message: x.message, recommendation: x.recommendation ?? '',
}));
