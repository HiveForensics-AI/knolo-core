import { mkdir, rmdir } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { BoxError } from './errors.js';

const WAIT_MS = 10_000;
const RETRY_MS = 50;

// mkdir is exclusive on both Windows and POSIX. Keep the lock inside output
// so aliases of the same directory share it, while different outputs do not.
// Never steal a lock based on age or a PID: a suspended writer can resume.
// An interrupted owner leaves the directory in place for operator recovery.
export async function withBuildLock<T>(
  output: string,
  action: () => Promise<T>
): Promise<T> {
  await mkdir(output, { recursive: true, mode: 0o700 });
  const lock = path.join(output, '.build.lock');
  const deadline = performance.now() + WAIT_MS;
  for (;;) {
    try {
      await mkdir(lock, { mode: 0o700 });
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const remaining = deadline - performance.now();
      if (remaining <= 0) {
        throw new BoxError(
          'BOX_BUSY',
          'Another build holds .build.lock. Retry later. If a writer was interrupted, stop all writers before recovering the output directory.'
        );
      }
      await delay(Math.min(RETRY_MS, remaining));
    }
  }
  let result: T;
  try {
    result = await action();
  } catch (error) {
    try {
      await rmdir(lock);
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        'Build failed and .build.lock cleanup also failed.',
        { cause: error }
      );
    }
    throw error;
  }
  await rmdir(lock);
  return result;
}
