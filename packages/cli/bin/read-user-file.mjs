import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Read a file the user named on the command line. The "not found" checks in
 * knolo.mjs use existsSync, which is also true for a directory, and Node's
 * EISDIR message ("illegal operation on a directory, read") names neither the
 * path nor the command. Every other error, including ENOENT, is rethrown as is.
 */
export function readUserFile(file, ...rest) {
  try {
    return readFileSync(file, ...rest);
  } catch (error) {
    if (error && error.code === 'EISDIR') {
      const relative = path.relative(process.cwd(), file);
      const shown = relative && !relative.startsWith("..") ? relative : file;
      throw new Error(`${shown} is a directory, not a file.`, { cause: error });
    }
    throw error;
  }
}
