import { spawn, type ChildProcess } from 'node:child_process';

export const DEFAULT_REBUILD_TIMEOUT_MS = 60_000;
export const MAX_REBUILD_TIMEOUT_MS = 600_000;
// How long a timed-out hook may take to die after it is killed. It bounds
// the wait if the kill itself hangs; a normal kill finishes far sooner.
export const REBUILD_KILL_GRACE_MS = 5_000;

export type RebuildSpec = {
  command: string;
  args: readonly string[];
  timeoutMs?: number;
};

const WINDOWS = process.platform === 'win32';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;

const TYPED_ARRAY_PROTO = OBJ_GET_PROTO(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasOwn(obj: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, obj, [key]);
}

function ownField(obj: object, key: PropertyKey): unknown {
  return hasOwn(obj, key)
    ? (obj as Record<PropertyKey, unknown>)[key]
    : undefined;
}

function hasInternalSlot(
  fn: ((...args: never[]) => unknown) | undefined,
  value: unknown
): boolean {
  if (!fn) return false;
  try {
    REFLECT_APPLY(fn, value, []);
    return true;
  } catch {
    return false;
  }
}

function isBuiltInExotic(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== undefined) return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (hasInternalSlot(DATA_VIEW_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(ARRAY_BUFFER_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(MAP_SIZE, value)) return true;
  if (hasInternalSlot(SET_SIZE, value)) return true;
  if (hasInternalSlot(DATE_VALUE_OF, value)) return true;
  if (hasInternalSlot(REGEXP_SOURCE, value)) return true;
  if (hasInternalSlot(NUMBER_VALUE_OF, value)) return true;
  if (hasInternalSlot(STRING_VALUE_OF, value)) return true;
  if (hasInternalSlot(BOOLEAN_VALUE_OF, value)) return true;
  if (hasInternalSlot(SYMBOL_VALUE_OF, value)) return true;
  if (hasInternalSlot(BIGINT_VALUE_OF, value)) return true;
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  try {
    if (ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !isBuiltInExotic(value);
  } catch {
    return false;
  }
}

function snapshotRebuildSpec(spec: unknown): {
  command: string;
  args: string[];
  timeoutMs: number;
} {
  if (!isPlainObject(spec)) {
    throw new TypeError('Rebuild spec must be a plain object.');
  }
  const command = ownField(spec, 'command');
  const rawArgs = ownField(spec, 'args');
  const rawTimeout = ownField(spec, 'timeoutMs');
  if (
    typeof command !== 'string' ||
    command.trim().length === 0 ||
    command.includes('\0')
  ) {
    throw new TypeError(
      'Rebuild command must be a non-empty string without NUL.'
    );
  }
  if (!Array.isArray(rawArgs)) {
    throw new TypeError('Rebuild args must be a dense array of strings.');
  }
  const len = rawArgs.length;
  if (!Number.isSafeInteger(len) || len < 0) {
    throw new TypeError('Rebuild args must be a dense array of strings.');
  }
  const args: string[] = [];
  for (let i = 0; i < len; i++) {
    if (!hasOwn(rawArgs, i)) {
      throw new TypeError('Rebuild args must not contain sparse holes.');
    }
    const arg = rawArgs[i];
    if (typeof arg !== 'string' || arg.includes('\0')) {
      throw new TypeError('Rebuild args must contain strings without NUL.');
    }
    args.push(arg);
  }
  let timeoutMs = DEFAULT_REBUILD_TIMEOUT_MS;
  if (rawTimeout !== undefined) {
    if (
      typeof rawTimeout !== 'number' ||
      !Number.isSafeInteger(rawTimeout) ||
      Object.is(rawTimeout, -0) ||
      rawTimeout < 1 ||
      rawTimeout > MAX_REBUILD_TIMEOUT_MS
    ) {
      throw new RangeError(
        `Rebuild timeoutMs must be an integer between 1 and ${MAX_REBUILD_TIMEOUT_MS}.`
      );
    }
    timeoutMs = rawTimeout;
  }
  return { command, args, timeoutMs };
}

// Resolves on exit, on a spawn error, and on timeout. It never rejects once
// validated, so the caller always refreshes from whatever files are installed
// and the pin checks decide what is served. A command that runs past its
// timeout is killed, so a hung hook cannot block every later tool call.
export function runConfiguredRebuild(spec: RebuildSpec): Promise<void> {
  let snapped: { command: string; args: string[]; timeoutMs: number };
  try {
    snapped = snapshotRebuildSpec(spec);
  } catch (error) {
    return Promise.reject(error);
  }
  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let childDone = false;
    let killDone = false;
    let grace: ReturnType<typeof setTimeout> | undefined;
    // On POSIX the hook leads its own process group, so a timeout also kills
    // the processes it started (npm run, npx) and none of them can write the
    // image after the call has moved on.
    const child = spawn(snapped.command, snapped.args, {
      stdio: 'ignore',
      detached: !WINDOWS,
      windowsHide: true,
    });
    // After a timeout, wait until the kill has finished and the hook has
    // exited. Resolving earlier lets the caller refresh, and the runner start
    // the next rebuild, while the killed hook can still write the image.
    const timer = setTimeout(() => {
      timedOut = true;
      grace = setTimeout(finish, REBUILD_KILL_GRACE_MS);
      killTree(child, () => {
        killDone = true;
        if (childDone) finish();
      });
    }, snapped.timeoutMs);
    function finish() {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (grace !== undefined) clearTimeout(grace);
      resolve();
    }
    function exited() {
      childDone = true;
      if (!timedOut || killDone) finish();
    }
    child.once('error', exited);
    child.once('close', exited);
  });
}

function killTree(child: ChildProcess, done: () => void): void {
  const pid = child.pid;
  if (pid === undefined) {
    done();
    return;
  }
  if (WINDOWS) {
    // taskkill runs asynchronously. The tree is gone only once it exits.
    const taskkill = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    taskkill.once('error', () => {
      child.kill('SIGKILL');
      done();
    });
    taskkill.once('close', done);
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
  done();
}
