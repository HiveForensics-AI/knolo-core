import { lstat, mkdir, rmdir } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { BoxError } from './errors.js';

const WAIT_MS = 10_000;
const RETRY_MS = 50;
// Windows can briefly return EPERM on mkdir while a just-removed lock
// directory is still delete-pending, or EBUSY/EPERM on rmdir while another
// process or scanner releases a handle. Bound retries so permanent permission
// or cleanup errors still surface with their real errno instead of BOX_BUSY.
const WINDOWS_EPERM_WAIT_MS = 1_000;
const WINDOWS_CLEANUP_WAIT_MS = 500;
const MAX_TIMER_MS = 2_147_483_647;
const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);

export type BuildLockOptions = {
  waitMs?: number;
  retryMs?: number;
  windowsEpermWaitMs?: number;
  windowsCleanupWaitMs?: number;
  platform?: NodeJS.Platform;
};

// mkdir is exclusive on both Windows and POSIX. Keep the lock inside output
// so aliases of the same directory share it, while different outputs do not.
// Never steal a lock based on age or a PID: a suspended writer can resume.
// An interrupted owner leaves the directory in place for operator recovery.
export async function withBuildLock<T>(
  output: string,
  action: () => Promise<T>,
  options: BuildLockOptions = {}
): Promise<T> {
  const opts =
    options && typeof options === 'object' ? options : ({} as BuildLockOptions);
  const waitMs = checkedDuration(ownOption(opts, 'waitMs'), WAIT_MS, 'waitMs');
  const retryMs = checkedDuration(
    ownOption(opts, 'retryMs'),
    RETRY_MS,
    'retryMs',
    1
  );
  const windowsEpermWaitMs = checkedDuration(
    ownOption(opts, 'windowsEpermWaitMs'),
    WINDOWS_EPERM_WAIT_MS,
    'windowsEpermWaitMs'
  );
  const windowsCleanupWaitMs = checkedDuration(
    ownOption(opts, 'windowsCleanupWaitMs'),
    WINDOWS_CLEANUP_WAIT_MS,
    'windowsCleanupWaitMs'
  );
  const platform = ownOption(opts, 'platform') ?? process.platform;

  await mkdir(output, { recursive: true, mode: 0o700 });
  const lock = path.join(output, '.build.lock');
  const deadline = performance.now() + waitMs;
  let sawEexist = false;
  let epermDeadline: number | undefined;
  for (;;) {
    try {
      await mkdir(lock, { mode: 0o700 });
      break;
    } catch (error) {
      const code = errnoCode(error);
      if (code === 'EEXIST') {
        sawEexist = true;
        epermDeadline = undefined;
        const remaining = deadline - performance.now();
        if (remaining <= 0) throw busyError();
        await delay(Math.max(1, Math.min(retryMs, remaining)));
        continue;
      }
      if (platform === 'win32' && code === 'EPERM') {
        const now = performance.now();
        epermDeadline ??= now + windowsEpermWaitMs;
        if (now >= epermDeadline) throw error;
        if (now >= deadline) {
          if (sawEexist) throw busyError();
          throw error;
        }
        const remaining = Math.min(deadline, epermDeadline) - now;
        await delay(Math.max(1, Math.min(retryMs, remaining)));
        continue;
      }
      throw error;
    }
  }
  let result: T;
  try {
    result = await action();
  } catch (error) {
    try {
      await removeBuildLock(lock, retryMs, windowsCleanupWaitMs, platform);
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        'Build failed and .build.lock cleanup also failed.',
        { cause: error }
      );
    }
    throw error;
  }
  await removeBuildLock(lock, retryMs, windowsCleanupWaitMs, platform);
  return result;
}

async function removeBuildLock(
  lock: string,
  retryMs: number,
  windowsCleanupWaitMs: number,
  platform: NodeJS.Platform
): Promise<void> {
  const deadline = performance.now() + windowsCleanupWaitMs;
  for (;;) {
    try {
      const info = await lstat(lock);
      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw new BoxError(
          'BOX_CONFIG',
          'Refusing to remove .build.lock because it is not a directory.'
        );
      }
      await rmdir(lock);
      return;
    } catch (error) {
      if (error instanceof BoxError) throw error;
      const code = errnoCode(error);
      if (platform !== 'win32' || (code !== 'EBUSY' && code !== 'EPERM')) {
        throw error;
      }
      const remaining = deadline - performance.now();
      if (remaining <= 0) throw error;
      await delay(Math.max(1, Math.min(retryMs, remaining)));
    }
  }
}

function busyError(): BoxError {
  return new BoxError(
    'BOX_BUSY',
    'Another build holds .build.lock. Retry later. If a writer was interrupted, stop all writers before recovering the output directory.'
  );
}

function checkedDuration(
  value: number | undefined,
  fallback: number,
  name: string,
  min = 0
): number {
  if (value === undefined) return fallback;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    Object.is(value, -0) ||
    value < min ||
    value > MAX_TIMER_MS
  ) {
    throw new RangeError(
      `${name} must be a finite number between ${min} and ${MAX_TIMER_MS}.`
    );
  }
  return value;
}

function errnoCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  try {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  } catch {
    return undefined;
  }
}

function ownOption<K extends keyof BuildLockOptions>(
  options: BuildLockOptions,
  key: K
): BuildLockOptions[K] {
  try {
    return HAS_OWN(options, key) ? options[key] : undefined;
  } catch {
    throw new BoxError('BOX_CONFIG', 'Build lock options could not be read.');
  }
}
