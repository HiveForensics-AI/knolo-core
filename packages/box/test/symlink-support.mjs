import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Windows hands out SeCreateSymbolicLinkPrivilege only to elevated accounts or
// machines with Developer Mode on, so a plain symlink throws EPERM there.
// Directory junctions need no privilege and resolve like a directory symlink,
// so the link tests can still run on an ordinary Windows workstation.
export async function linkDirectory(target, linkPath) {
  const absolute = path.resolve(path.dirname(linkPath), target);
  await symlink(
    absolute,
    linkPath,
    process.platform === 'win32' ? 'junction' : 'dir'
  );
}

export async function linkFile(target, linkPath) {
  const absolute = path.resolve(path.dirname(linkPath), target);
  await symlink(absolute, linkPath, 'file');
}

// File symlinks have no privilege-free equivalent, so probe once and let the
// affected tests report a skip instead of an EPERM failure.
function detectFileSymlinkSkip() {
  if (process.platform !== 'win32') return false;
  const probe = mkdtempSync(path.join(tmpdir(), 'knolo-symlink-probe-'));
  try {
    writeFileSync(path.join(probe, 'target.txt'), 'probe\n');
    symlinkSync(
      path.join(probe, 'target.txt'),
      path.join(probe, 'link.txt'),
      'file'
    );
    return false;
  } catch (error) {
    return `File symlinks need Developer Mode or an elevated account on Windows (${error?.code ?? 'unknown'}).`;
  } finally {
    rmSync(probe, { recursive: true, force: true });
  }
}

export const fileSymlinkSkip = detectFileSymlinkSkip();
