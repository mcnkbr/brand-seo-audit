import { existsSync, readFileSync } from 'node:fs';

// tiny .env loader so we don't need process.loadEnvFile (Node 20.12+). Never overrides vars that are already set.
export function parseDotEnv(src) {
  const out = {};
  for (const line of src.split(/\r?\n/)) {
    if (line.trim().startsWith('#')) continue;
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let val = m[2];
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    out[m[1]] = val;
  }
  return out;
}

export function loadDotEnv(env = process.env, file = '.env') {
  if (!existsSync(file)) return 0;
  let n = 0;
  for (const [k, val] of Object.entries(parseDotEnv(readFileSync(file, 'utf8')))) {
    if (env[k] === undefined) { env[k] = val; n++; }
  }
  return n;
}
