import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { loadDotEnv } from '../cli/dotenv.js';
import { createStore } from '../core/store.js';
import { createApp } from './app.js';

const HELP = `brand-audit dashboard - local web UI for the audit CLI

Usage:
  node server.js [--port 4173] [--host 127.0.0.1] [--dir .audit]

Binds to 127.0.0.1 by default. There is no authentication, so only use --host 0.0.0.0 on a
network you trust.
`;

export async function serve(argv = process.argv.slice(2), env = process.env) {
  loadDotEnv(env);
  const { values: v } = parseArgs({
    args: argv,
    options: {
      port: { type: 'string', default: env.PORT ?? '4173' },
      host: { type: 'string', default: '127.0.0.1' },
      dir: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (v.help) { console.log(HELP); return null; }
  const port = Number(v.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`--port must be 0-65535 (got ${v.port})`);

  const store = createStore(resolve(v.dir || env.AUDIT_DIR || '.audit'));
  const server = createApp({ store, env, host: v.host });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(port, v.host, ok); });
  const { port: actual } = server.address();
  const shown = v.host.includes(':') ? `[${v.host}]` : v.host;
  console.log(`brand-audit dashboard  http://${shown}:${actual}`);
  console.log(`runs are stored in ${store.dir}`);
  if (!['127.0.0.1', 'localhost', '::1'].includes(v.host)) console.warn('warning: bound to a non-loopback address and there is no authentication');
  return server;
}
