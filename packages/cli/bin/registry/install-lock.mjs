import { mkdir, realpath, rmdir } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const WAIT_MS = 10_000;
const RETRY_MS = 25;
const WINDOWS_RETRY_MS = 500;
export const INSTALL_RECOVERY_REQUIRED = 'KNOLO_INSTALL_RECOVERY_REQUIRED';

// Destination directories have exclusive locks. Canonical parent paths make
// directory aliases share a lock, and sorted acquisition avoids cycles.
// Recovery requires stopping the writers first, as for Box's build lock.
export async function withInstallLocks(
  targets,
  action,
  { waitMs = WAIT_MS } = {}
) {
  if (!Number.isFinite(waitMs) || waitMs < 0) {
    throw new RangeError('waitMs must be a finite non-negative number.');
  }
  const locks = [...new Set(await Promise.all(targets.map(lockPath)))].sort();
  const acquired = [];
  const errors = [];
  let result;
  try {
    const deadline = performance.now() + waitMs;
    for (const lock of locks) {
      await acquire(lock, deadline);
      acquired.push(lock);
    }
    result = await action();
  } catch (error) {
    if (error?.code === INSTALL_RECOVERY_REQUIRED) {
      error.message += ` Retained lock directories ${acquired.join(', ')}.`;
      throw error;
    }
    errors.push(error);
  }
  for (const lock of acquired.reverse()) {
    try {
      await release(lock);
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) {
    throw new AggregateError(
      errors,
      errors.map((error) => error?.message ?? String(error)).join('\n'),
      { cause: errors[0] }
    );
  }
  return result;
}

async function lockPath(target) {
  const absolute = path.resolve(target);
  await mkdir(path.dirname(absolute), { recursive: true });
  const parent = await realpath(path.dirname(absolute));
  return path.join(parent, '.knolo-add.lock');
}

async function acquire(lock, deadline) {
  let permissionDeadline;
  for (;;) {
    try {
      await mkdir(lock, { mode: 0o700 });
      return;
    } catch (error) {
      const now = performance.now();
      if (error?.code === 'EEXIST') {
        permissionDeadline = undefined;
        if (now >= deadline) {
          throw new Error(
            `Another knolo add holds ${lock}. Retry later. If an installer was interrupted, stop all installers using this path before removing the empty lock directory.`
          );
        }
      } else if (process.platform === 'win32' && error?.code === 'EPERM') {
        // A removed directory can remain delete-pending briefly on Windows.
        permissionDeadline ??= now + WINDOWS_RETRY_MS;
        if (now >= Math.min(deadline, permissionDeadline)) throw error;
      } else {
        throw error;
      }
      await delay(Math.min(RETRY_MS, deadline - now));
    }
  }
}

async function release(lock) {
  const deadline = performance.now() + WINDOWS_RETRY_MS;
  for (;;) {
    try {
      await rmdir(lock);
      return;
    } catch (error) {
      if (
        process.platform !== 'win32' ||
        !['EPERM', 'EBUSY'].includes(error?.code) ||
        performance.now() >= deadline
      ) {
        throw error;
      }
      await delay(RETRY_MS);
    }
  }
}
