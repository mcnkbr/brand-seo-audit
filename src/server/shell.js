/** Tiny command-line tokenizer for the web console (quotes supported, no shell involved). */
export function tokenize(line) {
  const out = [];
  let cur = '';
  let quote = null;
  let started = false;
  for (const ch of line) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
    } else if (/\s/.test(ch)) {
      if (cur || started) out.push(cur);
      cur = '';
      started = false;
    } else {
      cur += ch;
    }
  }
  if (quote) throw new Error('unterminated quote');
  if (cur || started) out.push(cur);
  return out;
}

const FORBIDDEN = /^--(output|dir)(=|$)/;

/** Strips an optional launcher prefix and refuses flags that would touch arbitrary paths. */
export function sanitizeArgs(tokens) {
  let args = [...tokens];
  if (args[0] === 'brand-audit') args.shift();
  else if (args[0] === 'node' && /audit\.js$/.test(args[1] ?? '')) args = args.slice(2);
  if (args.length > 40) throw new Error('too many arguments');
  for (const a of args) {
    if (FORBIDDEN.test(a)) throw new Error(`${a.split('=')[0]} is not available in the web console (runs are stored in the server's data folder)`);
  }
  return args;
}
