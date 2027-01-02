import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import {
  cachePath,
  LOCKFILE_NAME,
  lockfilePath,
  readLockfile,
} from './registry/lockfile.mjs';

const PACK_NAME =
  /^(?<name>[a-z0-9-]+\/[a-z0-9-]+)(?:@(?<version>[^@/\\]+))?$/u;

/**
 * Turns the pack argument of a command into a file path. It is a path, or the
 * name of a pack that `knolo add` installed, such as acme/refund-policy or
 * acme/refund-policy@1.2.0.
 */
export async function locatePack(spec) {
  const filePath = path.resolve(process.cwd(), spec);
  const match = PACK_NAME.exec(spec);
  if (!match || existsSync(filePath)) return filePath;

  const { name, version } = match.groups;
  const { packs } = await readLockfile(lockfilePath());
  const pin = packs && Object.hasOwn(packs, name) ? packs[name] : undefined;
  if (!pin) {
    throw new Error(
      `There is no file ${spec}, and ${LOCKFILE_NAME} has no pack ${name}. To install a pack, run "knolo add ${spec}".`
    );
  }
  if (version && version !== pin.version) {
    throw new Error(`${LOCKFILE_NAME} pins ${name} at ${pin.version}.`);
  }
  const reinstall = `Run "knolo add ${name}@${pin.version}".`;
  const cached = cachePath(homedir(), pin.sha256);
  if (!existsSync(cached)) {
    throw new Error(
      `${name}@${pin.version} is not in the cache of this computer. ${reinstall}`
    );
  }
  const sha256 = createHash('sha256').update(readFileSync(cached));
  if (sha256.digest('hex') !== pin.sha256) {
    throw new Error(
      `The cached file of ${name}@${pin.version} does not match its pin. ${reinstall}`
    );
  }
  return cached;
}
