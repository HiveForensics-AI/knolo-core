import { isAbsolute, resolve, sep } from 'node:path';

/**
 * Bind a relative store path to the current directory, so that a later
 * `process.chdir()` cannot point an open store at another file. An absolute
 * path stays as it is, and so does a path that names no file, which the caller
 * rejects.
 */
export function bindFilePath(filePath: string): string {
  const namesNoFile = /(?:^|[\\/])\.{0,2}$|^\s+$/u;
  if (isAbsolute(filePath) || namesNoFile.test(filePath)) return filePath;
  // POSIX follows the link in `link/../file` first. resolve() would drop both
  // parts and name another file.
  return sep === '/' ? `${process.cwd()}/${filePath}` : resolve(filePath);
}
