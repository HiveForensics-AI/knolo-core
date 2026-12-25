import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { MAX_ARTIFACT_BYTES } from './artifacts.mjs';
import { cachePath, lockfilePath, readLockfile } from './lockfile.mjs';
import { parsePackName } from './specs.mjs';

async function checkFile(file, digest) {
  try {
    const info = await lstat(file);
    if (!info.isFile()) return 'not-file';
    if (info.size > MAX_ARTIFACT_BYTES) return 'oversized';
    const hash = createHash('sha256');
    let size = 0;
    for await (const chunk of createReadStream(file)) {
      size += chunk.length;
      if (size > MAX_ARTIFACT_BYTES) return 'oversized';
      hash.update(chunk);
    }
    return hash.digest('hex') === digest ? 'ok' : 'mismatch';
  } catch (error) {
    if (error.code === 'ENOENT') return 'missing';
    if (error.code === 'EACCES' || error.code === 'EPERM') return 'unreadable';
    throw error;
  }
}

export async function runCacheCheck(args) {
  const json = args.length === 2 && args[1] === '--json';
  if (args[0] !== 'check' || (args.length !== 1 && !json)) {
    throw new Error('Usage: knolo cache check [--json]');
  }
  const lock = await readLockfile(lockfilePath(), { required: true });
  const entries = lock.packs ?? {};
  const home = homedir();
  const statuses = new Map();
  const packs = [];
  for (const name of Object.keys(entries).sort()) {
    if (parsePackName(name).name !== name)
      throw new Error('Invalid pack name in lockfile.');
    const digest = entries[name]?.sha256;
    const file = cachePath(home, digest);
    if (!statuses.has(digest)) {
      statuses.set(digest, await checkFile(file, digest));
    }
    packs.push({ name, status: statuses.get(digest) });
  }
  if (json) console.log(JSON.stringify({ packs }, null, 2));
  else if (!packs.length) console.log('No locked packs.');
  else for (const row of packs) console.log(row.name, row.status);
  return packs.every((row) => row.status === 'ok') ? 0 : 1;
}
