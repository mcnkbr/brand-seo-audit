import { resolve } from 'node:path';
import { createStore } from './store.js';

/**
 * Everything a command needs, passed explicitly instead of through globals. Tests inject env, cwd,
 * output functions and crawler dependencies (fetchFn, lookup, sleep).
 */
export function createContext(opts, {
  env = process.env,
  cwd = process.cwd(),
  log = console.log,
  out = (s) => process.stdout.write(s.endsWith('\n') ? s : `${s}\n`),
  warn = console.warn,
  crawlerDeps = {},
  now = () => new Date(),
} = {}) {
  return {
    opts,
    env,
    store: createStore(resolve(cwd, opts.dir)),
    log,
    out,
    warn,
    crawlerDeps,
    now,
  };
}
