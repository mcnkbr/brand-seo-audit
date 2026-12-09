import { findings, list, run, show } from '../commands/index.js';
import { createContext } from '../core/context.js';
import { loadDotEnv } from './dotenv.js';
import { HELP } from './help.js';
import { parseOptions } from './options.js';

const COMMAND_FNS = { run, list, show, findings };

export async function main(argv = process.argv.slice(2), env = process.env) {
  try {
    loadDotEnv(env);
    const opts = parseOptions(argv, env);
    if (opts.cmd === 'help') { console.log(HELP); return 0; }
    // json/csv: stdout carries only the data, progress goes to stderr
    const ctx = createContext(opts, { env, ...(opts.format === 'table' ? {} : { log: console.error }) });
    await COMMAND_FNS[opts.cmd](ctx);
    return 0;
  } catch (e) {
    console.error(`Error: ${e.message}`);
    return 1;
  }
}
