import { mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeAtomic } from '../lib/fs.js';
import { withLock } from '../lib/lock.js';
import { isValidDomain } from './domains.js';

const ID_RE = /^run-\d{8}T\d{6}Z(?:-\d+)?$/;

/**
 * Local-file store: one JSON document per audit run, grouped by domain.
 *   <dir>/<domain>/run-20260101T120000Z.json
 * No database, nothing to install; the files are plain JSON you can diff, commit or feed to other tools.
 */
export function createStore(dir) {
  const domainDir = (domain) => join(dir, domain);

  async function ids(domain) {
    try {
      return (await readdir(domainDir(domain))).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((id) => ID_RE.test(id));
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
  }

  const read = async (domain, id) => JSON.parse(await readFile(join(domainDir(domain), `${id}.json`), 'utf8'));

  return {
    dir,

    async saveRun(domain, run) {
      await mkdir(domainDir(domain), { recursive: true });
      const stamp = new Date(run.startedAt).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
      const taken = new Set(await ids(domain));
      let id = `run-${stamp}`;
      for (let n = 2; taken.has(id); n++) id = `run-${stamp}-${n}`;
      const saved = { id, ...run };
      await writeAtomic(join(domainDir(domain), `${id}.json`), `${JSON.stringify(saved, null, 2)}\n`);
      return saved;
    },

    /** Newest first. */
    async listRuns(domain) {
      const runs = await Promise.all((await ids(domain)).map((id) => read(domain, id)));
      return runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt) || b.id.localeCompare(a.id));
    },

    async getRun(domain, id = 'latest') {
      if (id === 'latest') {
        const [latest] = await this.listRuns(domain);
        if (!latest) throw new Error(`no saved runs for ${domain}. Run: brand-audit run --domain ${domain}`);
        return latest;
      }
      if (!ID_RE.test(id)) throw new Error(`invalid run id: ${id}`);
      try {
        return await read(domain, id);
      } catch (e) {
        if (e.code === 'ENOENT') throw new Error(`run ${id} not found for ${domain}`);
        throw e;
      }
    },

    /** Domains that have a folder in the store, alphabetical. */
    async listDomains() {
      try {
        const entries = await readdir(dir, { withFileTypes: true });
        return entries.filter((e) => e.isDirectory() && isValidDomain(e.name)).map((e) => e.name).sort();
      } catch (e) {
        if (e.code === 'ENOENT') return [];
        throw e;
      }
    },

    async withLock(fn) {
      await mkdir(dir, { recursive: true });
      return withLock(join(dir, 'lock'), fn);
    },
  };
}
