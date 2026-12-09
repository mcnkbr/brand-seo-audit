import { open, readFile, rm, stat } from 'node:fs/promises';

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

async function acquire(file, isAlive) {
  for (let i = 0; i < 2; i++) {
    try {
      const fh = await open(file, 'wx');
      await fh.writeFile(String(process.pid));
      await fh.close();
      return;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const pid = Number(await readFile(file, 'utf8').catch(() => ''));
      // an empty file means its owner is between creating and writing it, so give it a moment
      const young = !pid && Date.now() - (await stat(file).catch(() => ({ mtimeMs: 0 }))).mtimeMs < 2000;
      if (young || (pid && isAlive(pid))) {
        throw new Error(`another run is using this folder${pid ? ` (pid ${pid})` : ''}. Wait for it to finish, or delete ${file} if it is stale`);
      }
      await rm(file, { force: true }); // left behind by a crashed run
    }
  }
  throw new Error(`could not take the lock ${file}`);
}

// Runs fn while holding a lock file, so two runs can't write the same store at once.
export async function withLock(file, fn, { isAlive = pidAlive } = {}) {
  await acquire(file, isAlive);
  try {
    return await fn();
  } finally {
    await rm(file, { force: true });
  }
}
