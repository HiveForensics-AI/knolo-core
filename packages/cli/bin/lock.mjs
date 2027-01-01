import { readLockfile, lockfilePath } from './registry/lockfile.mjs';

export async function runLockCli(args, options = {}) {
  const action = args[0];
  if (action !== 'history') {
    throw new Error(
      'Usage: knolo lock history [publisher/slug]\n\nPrints the current pin and any previous pins kept in knolo.lock.json history.'
    );
  }
  const name = args[1];
  if (args.length > 2) {
    throw new Error('Usage: knolo lock history [publisher/slug]');
  }
  const cwd = options.cwd ?? process.cwd();
  const lock = await readLockfile(lockfilePath(cwd));
  const packs =
    lock.packs && typeof lock.packs === 'object' && !Array.isArray(lock.packs)
      ? lock.packs
      : {};
  const names = name ? [name] : Object.keys(packs).sort();
  const report = {
    registry: typeof lock.registry === 'string' ? lock.registry : null,
    packs: {},
  };
  for (const packName of names) {
    const entry = Object.hasOwn(packs, packName) ? packs[packName] : undefined;
    if (!entry) {
      throw new Error(`Pack ${packName} is not in knolo.lock.json.`);
    }
    report.packs[packName] = {
      current: {
        version: entry.version,
        sha256: entry.sha256,
        ...(typeof entry.stateRoot === 'string'
          ? { stateRoot: entry.stateRoot }
          : {}),
        ...(typeof entry.license === 'string' ? { license: entry.license } : {}),
      },
      history: Array.isArray(entry.history) ? entry.history : [],
    };
  }
  (options.print ?? console.log)(JSON.stringify(report, null, 2));
  return report;
}
