import { mkdir, rmdir } from 'node:fs/promises';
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
  const opts = isPlainOptionsRecord(options)
    ? (options as BuildLockOptions)
    : ({} as BuildLockOptions);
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
        await delay(Math.min(retryMs, remaining));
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
        await delay(Math.min(retryMs, remaining));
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
      await rmdir(lock);
      return;
    } catch (error) {
      const code = errnoCode(error);
      if (platform !== 'win32' || (code !== 'EBUSY' && code !== 'EPERM')) {
        throw error;
      }
      const remaining = deadline - performance.now();
      if (remaining <= 0) throw error;
      await delay(Math.min(retryMs, remaining));
    }
  }
}

function busyError(): BoxError {
  return new BoxError(
    'BOX_BUSY',
    'Another build holds .build.lock. Retry later. If a writer was interrupted, stop all writers before recovering the output directory.'
  );
}

const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag))
    return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  try {
    MAP_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Map */
  }
  try {
    SET_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Set */
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    /* not RegExp */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try {
      DATA_VIEW_BYTE_LENGTH_PROBE.call(value);
      return true;
    } catch {
      /* not DataView */
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
    }
  }
  return false;
}

function isPlainOptionsRecord(
  value: unknown
): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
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
  return error && typeof error === 'object'
    ? (error as NodeJS.ErrnoException).code
    : undefined;
}

function ownOption<K extends keyof BuildLockOptions>(
  options: BuildLockOptions,
  key: K
): BuildLockOptions[K] {
  return Object.prototype.hasOwnProperty.call(options, key)
    ? options[key]
    : undefined;
}
