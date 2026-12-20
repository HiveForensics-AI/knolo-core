import { realpath } from 'node:fs/promises';
import path from 'node:path';

type PathApi = Pick<typeof path, 'relative' | 'sep'>;

const DRIVE_PREFIX = /^([a-z]):(?=[\\/]|$)/u;

/**
 * Upper-case a leading Windows drive letter (`c:\x` -> `C:\x`).
 * Paths without a drive prefix are returned unchanged, so this is a no-op on
 * POSIX paths.
 */
export function normalizeDriveLetter(value: string): string {
  return value.replace(DRIVE_PREFIX, (_match, letter: string) => {
    return `${letter.toUpperCase()}:`;
  });
}

/**
 * Convert a path to forward slashes by splitting on the platform separator.
 * On POSIX a backslash is a legal file name character, so it is left alone;
 * on Windows `path.sep` is `\` and both separators already resolve to it.
 * Pass `path.win32` to apply Windows rules on any host.
 */
export function toPosixPath(value: string, pathApi: PathApi = path): string {
  return pathApi.sep === '/' ? value : value.split(pathApi.sep).join('/');
}

/**
 * Relative path from `from` to `to`, as it must be recorded in a manifest or
 * hashed: forward slashes only, independent of the host platform.
 */
export function toPosixRelative(
  from: string,
  to: string,
  pathApi: PathApi = path
): string {
  return toPosixPath(pathApi.relative(from, to), pathApi);
}

/**
 * `path.resolve` with a canonical drive letter, for any absolute path that is
 * stored in a config file or a pin. A no-op on POSIX.
 */
export function resolvePath(...segments: string[]): string {
  return normalizeDriveLetter(path.resolve(...segments));
}

/**
 * Canonical form of a root: resolved through `realpath`, with the drive
 * letter upper-cased. Throws what `realpath` throws when the root is missing.
 */
export async function canonicalRoot(root: string): Promise<string> {
  return normalizeDriveLetter(await realpath(root));
}
