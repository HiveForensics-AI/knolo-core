import { readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';

/**
 * Remove a temporary folder this process created.
 *
 * rmSync() in some Node 24 releases misreads non-ASCII paths on Windows. The
 * temp folder is under the user profile, so for an account such as
 * C:\Users\홍길동 the process exits without an error, or the folder stays.
 * The single-entry calls used here do not have that problem.
 */
export function removeTempDir(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) removeTempDir(target);
    else unlinkSync(target);
  }
  rmdirSync(dir);
}
