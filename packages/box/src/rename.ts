import { rename } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

// Windows refuses to rename a file that another handle still has open, such as
// a reader in another process or a virus scanner. It reports EPERM, EACCES, or
// EBUSY until that handle closes, where POSIX replaces the name at once.
const WINDOWS_RENAME_RETRY_MS = [10, 20, 40, 80, 160, 320] as const;
const WINDOWS_RENAME_BUSY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);

/**
 * Rename `from` onto `to`, retrying transient Windows sharing errors with
 * bounded backoff (up to 630 ms total across 6 retries) before rethrowing.
 * Non-Windows hosts and non-transient errors fail immediately on the first try.
 */
export async function renameOver(
  from: string,
  to: string,
  platform: NodeJS.Platform = process.platform
): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const waitMs = WINDOWS_RENAME_RETRY_MS[attempt];
      if (
        platform !== 'win32' ||
        waitMs === undefined ||
        !WINDOWS_RENAME_BUSY_CODES.has(errnoCode(error) ?? '')
      ) {
        throw error;
      }
      await delay(waitMs);
    }
  }
}

function errnoCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object' || !('code' in error)) {
    return undefined;
  }
  const { code } = error as { code?: unknown };
  return typeof code === 'string' ? code : undefined;
}
