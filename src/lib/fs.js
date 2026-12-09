import { rename, rm, writeFile } from 'node:fs/promises';

// Write to a temp file next to the target and rename it over, so a crash or a second process
// never leaves a half-written file behind.
export async function writeAtomic(path, data) {
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  try {
    await writeFile(tmp, data);
    await rename(tmp, path);
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
}
