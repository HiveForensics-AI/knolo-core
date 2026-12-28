// Some tests need real symlinks. Windows refuses symlink() with EPERM unless
// Developer Mode is on or the process is elevated, so on a stock Windows
// account those tests fail on setup and hide real results. Use `it`
// from this file for a test that needs symlinks:
//
//   import { it } from '../../../scripts/symlink-support.mjs';
//   it('a symlink is refused', async () => { ... });
//
// `it` is `test` with that skip applied. It is named `it` on purpose: Prettier
// formats `it('name', async () => {` like `test(...)`, so switching a test to
// it does not reflow its body. `symlinkSkip` is
// `false` wherever symlinks work (Linux, macOS, Windows CI runners), so
// nothing changes there. Where they do not, it is
// the reason string, which `node --test` prints next to the skipped test.
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const UNAVAILABLE = new Set(['EPERM', 'EACCES', 'ENOSYS', 'ENOTSUP', 'UNKNOWN']);

function probe() {
  const directory = mkdtempSync(path.join(tmpdir(), 'knolo-symlink-probe-'));
  try {
    writeFileSync(path.join(directory, 'target'), 'x');
    symlinkSync('target', path.join(directory, 'link'));
    return false;
  } catch (error) {
    if (!UNAVAILABLE.has(error.code)) throw error;
    return `this account cannot create symlinks (${error.code}); on Windows turn on Developer Mode or run elevated`;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export const symlinkSkip = probe();

/** `test`, skipped with a reason when this account cannot create symlinks. */
export function it(name, fn) {
  return test(name, { skip: symlinkSkip }, fn);
}
