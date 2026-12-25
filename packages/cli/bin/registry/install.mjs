import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { runHubAdd } from './commands.mjs';
import {
  cachePath,
  LOCKFILE_NAME,
  lockfilePath,
  readLockfile,
} from './lockfile.mjs';
import { pinFromEntry } from './outdated.mjs';

/** Puts every pack of knolo.lock.json into the local cache. */
export async function runHubInstall(
  args,
  {
    cwd = process.cwd(),
    homeDir = homedir(),
    print = console.log,
    ...rest
  } = {}
) {
  for (const arg of args) {
    if (arg === '--force' || arg === '--json') continue;
    if (arg.startsWith('-'))
      throw new Error(`Unknown flag for install: ${arg}`);
    throw new Error(
      `knolo install reads ${LOCKFILE_NAME} and takes no name. To add a pack, run "knolo add ${arg}".`
    );
  }
  const json = args.includes('--json');

  const lockfile = await readLockfile(lockfilePath(cwd), { required: true });
  const locked = lockfile.packs ?? {};
  const packs = [];
  for (const name of Object.keys(locked).sort()) {
    const pin = pinFromEntry(name, locked[name]);
    const spec = `${name}@${pin.version}`;
    const filePath = cachePath(homeDir, pin.sha256);
    const cached = (await sha256OfFile(filePath)) === pin.sha256;
    if (!cached) {
      const addArgs = [spec];
      if (lockfile.registry) addArgs.push('--registry', lockfile.registry);
      if (args.includes('--force')) addArgs.push('--force');
      try {
        await runHubAdd(addArgs, {
          ...rest,
          cwd,
          homeDir,
          pin,
          print: () => {},
        });
      } catch (error) {
        throw new Error(`Could not install ${spec}: ${error.message}`, {
          cause: error,
        });
      }
    }
    const status = cached ? 'cached' : 'added';
    packs.push({
      name,
      version: pin.version,
      sha256: pin.sha256,
      path: filePath,
      status,
    });
    if (!json) print(`${status.padEnd(6)} ${spec}`);
  }
  if (json) print(JSON.stringify({ packs }, null, 2));
  else if (packs.length === 0) print(`${LOCKFILE_NAME} pins no packs.`);
  return { packs };
}

async function sha256OfFile(filePath) {
  try {
    return createHash('sha256')
      .update(await readFile(filePath))
      .digest('hex');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}
