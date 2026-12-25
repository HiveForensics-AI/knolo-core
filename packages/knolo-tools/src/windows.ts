import { rename, unlink } from 'node:fs/promises';
import * as path from 'node:path';

// Windows rejects rename() and unlink() with EPERM, EACCES, or EBUSY when
// another handle briefly holds the file (for example Windows Defender, a
// search indexer, or a concurrent reader), whereas POSIX completes at once.
export const WINDOWS_FS_RETRY_MS = [10, 20, 40, 80, 160, 320] as const;

const WINDOWS_FS_BUSY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
const WINDOWS_DRIVE_ABSOLUTE = /^[A-Za-z]:[\\/]/u;
const WINDOWS_EXTENDED_DRIVE = /^\\\\\?\\[A-Za-z]:\\/u;
const WINDOWS_EXTENDED_UNC = /^\\\\\?\\UNC\\([^\\/]+)\\([^\\/]+)(?:\\|$)/iu;
const WINDOWS_UNC_SHARE = /^(?:\\\\|\/\/)([^\\/]+)[\\/]([^\\/]+)(?:[\\/]|$)/u;

function isValidUncSegment(segment: string): boolean {
  return (
    segment.trim().length > 0 &&
    segment !== '.' &&
    segment !== '..' &&
    segment !== '?'
  );
}

function isWindowsUncPath(filePath: string): boolean {
  const extended = WINDOWS_EXTENDED_UNC.exec(filePath);
  if (extended) {
    return isValidUncSegment(extended[1]) && isValidUncSegment(extended[2]);
  }
  const unc = WINDOWS_UNC_SHARE.exec(filePath);
  if (unc) {
    return isValidUncSegment(unc[1]) && isValidUncSegment(unc[2]);
  }
  return false;
}

/**
 * Returns true when `filePath` is a fully qualified absolute path on
 * `platform`. On Windows, Node's `path.isAbsolute()` also returns true for
 * drive-relative paths (`/foo`, `\foo`) and incomplete UNC roots (`\\server`),
 * which silently change meaning with the current working drive.
 */
export function isAbsolutePath(
  filePath: unknown,
  platform: NodeJS.Platform = process.platform
): filePath is string {
  if (
    typeof filePath !== 'string' ||
    filePath.length === 0 ||
    filePath.includes('\0')
  ) {
    return false;
  }
  if (platform === 'win32') {
    return (
      WINDOWS_DRIVE_ABSOLUTE.test(filePath) ||
      WINDOWS_EXTENDED_DRIVE.test(filePath) ||
      isWindowsUncPath(filePath)
    );
  }
  return path.posix.isAbsolute(filePath);
}

export type WindowsRetryOptions = {
  assertCurrent?: () => void;
  platform?: NodeJS.Platform;
  delaysMs?: readonly number[];
  sleep?: (ms: number) => Promise<void>;
};

export type RenameWithWindowsRetryOptions = WindowsRetryOptions & {
  renameFn?: (from: string, to: string) => Promise<void>;
};

export type UnlinkWithWindowsRetryOptions = WindowsRetryOptions & {
  unlinkFn?: (filePath: string) => Promise<void>;
};

export async function renameWithWindowsRetry(
  from: string,
  to: string,
  options: RenameWithWindowsRetryOptions = {}
): Promise<void> {
  const renameFn = options.renameFn ?? rename;
  await retryOnWindowsLock(() => renameFn(from, to), options);
}

export async function unlinkWithWindowsRetry(
  filePath: string,
  options: UnlinkWithWindowsRetryOptions = {}
): Promise<void> {
  const unlinkFn = options.unlinkFn ?? unlink;
  await retryOnWindowsLock(() => unlinkFn(filePath), options);
}

async function retryOnWindowsLock(
  operation: () => Promise<void>,
  options: WindowsRetryOptions
): Promise<void> {
  const platform = options.platform ?? process.platform;
  const delays = options.delaysMs ?? WINDOWS_FS_RETRY_MS;
  const sleep = options.sleep ?? delayMs;
  for (let attempt = 0; ; attempt += 1) {
    options.assertCurrent?.();
    try {
      await operation();
      return;
    } catch (error) {
      const wait = delays[attempt];
      if (
        platform !== 'win32' ||
        wait === undefined ||
        !isWindowsBusyError(error)
      ) {
        throw error;
      }
      await sleep(wait);
    }
  }
}

function isWindowsBusyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  try {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' && WINDOWS_FS_BUSY_CODES.has(code);
  } catch {
    return false;
  }
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
