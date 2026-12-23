import { watch, type FSWatcher } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { SCOPE_NAMES, type BoxConfig } from './config.js';
import { rebuildChanged, type BoxRebuild } from './build.js';
import { BoxError } from './errors.js';

export const DEFAULT_WATCH_DEBOUNCE_MS = 1_000;
export const DEFAULT_WATCH_INTERVAL_MS = 30_000;
export const MAX_WATCH_MS = 24 * 60 * 60 * 1000;

export type BoxWatchOptions = {
  /** Quiet period after the last file event before the scopes are checked. */
  debounceMs?: number;
  /**
   * Fallback check that runs even without file events. It picks up a root
   * created after the watch started and filesystems that drop events.
   * 0 turns it off.
   */
  intervalMs?: number;
  /** Abort to close every watcher and resolve the returned promise. */
  signal?: AbortSignal;
  /** Called once per rebuild attempt, after the images and pins are written. */
  onRebuild?: (event: BoxRebuild) => void;
  /** Called with one short line for stderr. */
  onLog?: (line: string) => void;
  now?: () => Date;
};

/**
 * Watch every scope root and rebuild the changed scopes after a quiet period.
 *
 * Nonrecursive parent watches detect a removed or replaced scope root without
 * watching sibling trees. The watcher only decides when to check.
 * `rebuildChanged` still decides whether to build, by comparing each scope's
 * source fingerprint with its pin.
 * A rebuild therefore uses the same staging and atomic swap as `build` and
 * `ensure-fresh`, and a failed rebuild keeps the previous images and pins.
 * Checks never overlap: a change seen during a rebuild schedules one more
 * check after it.
 */
export async function watchBox(
  config: BoxConfig,
  options: BoxWatchOptions = {}
): Promise<void> {
  const debounceMs = checkedMs(
    options.debounceMs ?? DEFAULT_WATCH_DEBOUNCE_MS,
    'debounce'
  );
  const intervalMs = checkedMs(
    options.intervalMs ?? DEFAULT_WATCH_INTERVAL_MS,
    'interval'
  );
  const signal = options.signal;
  if (signal?.aborted) return;

  const rawLog = options.onLog ?? (() => undefined);
  const log = (line: string): void => {
    try {
      rawLog(line);
    } catch {
      // Never let a failing logger turn a background watch tick into an unhandled rejection.
    }
  };
  const now = options.now ?? (() => new Date());
  const output = path.resolve(config.output);
  const roots = watchRoots(config);
  type WatchedDirectory = { watcher: FSWatcher; dev: number; ino: number };
  const watchers = new Map<string, WatchedDirectory>();
  const parentWatchers = new Map<string, WatchedDirectory>();
  const parentNames = new Map<string, Set<string>>();
  for (const root of roots) {
    const parent = path.dirname(root);
    const names = parentNames.get(parent) ?? new Set<string>();
    names.add(path.basename(root));
    parentNames.set(parent, names);
  }
  let recursiveUnsupported = false;
  let debounce: NodeJS.Timeout | undefined;
  let interval: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;
  let pending = false;
  let closed = false;

  const closeWatchers = (): void => {
    for (const { watcher } of watchers.values()) watcher.close();
    watchers.clear();
    for (const { watcher } of parentWatchers.values()) watcher.close();
    parentWatchers.clear();
  };

  const onAbort = (): void => {
    closed = true;
    if (debounce) {
      clearTimeout(debounce);
      debounce = undefined;
    }
    if (interval) {
      clearInterval(interval);
      interval = undefined;
    }
    closeWatchers();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  const check = (): void => {
    if (closed) return;
    if (running) {
      pending = true;
      return;
    }
    running = (async () => {
      do {
        pending = false;
        await attachMissing();
        if (closed) break;
        try {
          const result = await rebuildChanged(config, now());
          if (result) {
            log(
              result.ok
                ? `rebuilt ${result.scopes.join(', ')}`
                : `rebuild of ${result.scopes.join(', ')} failed: ${result.reason}`
            );
            options.onRebuild?.(result);
          }
        } catch (error) {
          log(
            `check failed: ${error instanceof Error ? error.message : 'unknown error'}`
          );
          // Keep a contended check pending even when interval polling is off.
          // schedule() also respects shutdown and the configured debounce.
          if (error instanceof BoxError && error.code === 'BOX_BUSY')
            schedule();
        }
      } while (pending && !closed);
    })().finally(() => {
      running = undefined;
    });
  };

  const schedule = (): void => {
    if (closed) return;
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => {
      debounce = undefined;
      check();
    }, debounceMs);
  };

  const attach = async (root: string, names?: Set<string>): Promise<void> => {
    const handles = names ? parentWatchers : watchers;
    if (closed || (!names && recursiveUnsupported)) return;
    const previous = handles.get(root);
    let info;
    try {
      info = await stat(root);
      if (!info.isDirectory()) throw new Error('not a directory');
    } catch {
      previous?.watcher.close();
      if (handles.get(root) === previous) handles.delete(root);
      return;
    }
    if (closed || (!names && recursiveUnsupported)) return;
    // fs.watch follows the old directory after a rename on inode-based hosts.
    // Reattach when the configured path now identifies a different directory.
    if (previous?.dev === info.dev && previous.ino === info.ino) return;
    previous?.watcher.close();
    handles.delete(root);
    let watcher: FSWatcher;
    try {
      watcher = watch(root, { recursive: !names, persistent: true });
    } catch (error) {
      if (
        !names &&
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM'
      ) {
        recursiveUnsupported = true;
        log('recursive watch is not available here; using the interval only');
        return;
      }
      log(`cannot watch ${root}`);
      return;
    }
    if (closed) {
      watcher.close();
      return;
    }
    const entry = { watcher, dev: info.dev, ino: info.ino };
    handles.set(root, entry);
    const detach = (): void => {
      watcher.close();
      if (handles.get(root) === entry) handles.delete(root);
      schedule();
    };
    watcher.on('change', (event, name) => {
      // On Windows, removing a watched directory does not emit 'error';
      // libuv loops emitting 'rename' with the watched directory's own
      // absolute path, starving debounce until the watcher is closed.
      if (
        process.platform === 'win32' &&
        event === 'rename' &&
        Boolean(name) &&
        path.isAbsolute(String(name))
      ) {
        detach();
        return;
      }
      // A nonrecursive parent watch observes deletion and recreation of a
      // configured root, including a root absent for longer than the debounce.
      if (names) {
        if (!name || matchesWatchedName(names, String(name))) schedule();
        return;
      }
      if (name && insideOutput(path.resolve(root, String(name)), output)) {
        return;
      }
      schedule();
    });
    watcher.on('error', () => {
      // The root was removed or became unreadable. Drop this watcher, let the
      // next check mark the scope stale, and attach again once it returns.
      detach();
    });
  };

  const attachMissing = async (): Promise<void> => {
    for (const [parent, names] of parentNames) {
      if (closed) return;
      await attach(parent, names);
    }
    for (const root of roots) {
      if (closed) return;
      await attach(root);
    }
  };

  try {
    await attachMissing();
    if (closed) {
      closeWatchers();
      return;
    }
    log(
      `watching ${watchers.size} of ${roots.length} root${roots.length === 1 ? '' : 's'}` +
        (intervalMs > 0 ? `, checking every ${intervalMs} ms` : '')
    );
    if (roots.length === 0) {
      log('no scope has a root; add roots to the box config');
    }

    // The first check catches changes made while nothing was watching.
    check();
    if (intervalMs > 0 && !closed) interval = setInterval(check, intervalMs);

    await new Promise<void>((resolve) => {
      if (!signal) return;
      if (closed || signal.aborted) return resolve();
      signal.addEventListener('abort', () => resolve(), { once: true });
    });
  } finally {
    signal?.removeEventListener('abort', onAbort);
    onAbort();
    await running;
    closeWatchers();
  }
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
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
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_VALUE_OF = [
  String.prototype.valueOf,
  Number.prototype.valueOf,
  Boolean.prototype.valueOf,
  Symbol.prototype.valueOf,
  ...(typeof BigInt === 'function' ? [BigInt.prototype.valueOf] : []),
];
const PROBE_OBJ = {};
const NOOP = (): void => {};

function hasExoticBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [PROBE_OBJ]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [PROBE_OBJ]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(DATA_VIEW_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG, value, []) !== undefined) return true;
    } catch {
      /* not TypedArray */
    }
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
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [PROBE_OBJ]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of BOXED_VALUE_OF) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function readOwnSafe(
  target: object,
  key: PropertyKey
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    const present = Reflect.apply(HAS_OWN, target, [key]) as boolean;
    return {
      ok: true,
      present,
      value: present
        ? (target as Record<PropertyKey, unknown>)[key]
        : undefined,
    };
  } catch {
    return { ok: false };
  }
}

function isPlainNonArrayObject(
  value: unknown
): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

export function watchRoots(config: BoxConfig): string[] {
  if (!isPlainNonArrayObject(config)) {
    throw new BoxError('BOX_CONFIG', 'Box config must be an object.');
  }
  const scopesRead = readOwnSafe(config, 'scopes');
  if (!scopesRead.ok || !isPlainNonArrayObject(scopesRead.value)) {
    throw new BoxError('BOX_CONFIG', 'Box config scopes must be an object.');
  }
  const scopes = scopesRead.value;
  const roots = new Map<string, string>();
  const caseInsensitive = process.platform === 'win32';
  for (const name of SCOPE_NAMES) {
    const scopeRead = readOwnSafe(scopes, name);
    if (!scopeRead.ok || !isPlainNonArrayObject(scopeRead.value)) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box scope "${name}" roots must be an array of paths.`
      );
    }
    const scopeRootsRead = readOwnSafe(scopeRead.value, 'roots');
    if (!scopeRootsRead.ok || !isArraySafe(scopeRootsRead.value)) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box scope "${name}" roots must be an array of paths.`
      );
    }
    const scopeRoots = scopeRootsRead.value;
    let len: number;
    try {
      len = scopeRoots.length;
    } catch {
      throw new BoxError(
        'BOX_CONFIG',
        `Box scope "${name}" roots must be an array of paths.`
      );
    }
    if (!Number.isSafeInteger(len) || len < 0 || Object.is(len, -0)) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box scope "${name}" roots must be an array of paths.`
      );
    }
    for (let index = 0; index < len; index += 1) {
      const entryRead = readOwnSafe(scopeRoots, index);
      if (!entryRead.ok || !entryRead.present) {
        throw new BoxError(
          'BOX_CONFIG',
          `Box scope "${name}" roots must not be sparse.`
        );
      }
      const root = entryRead.value;
      if (
        typeof root !== 'string' ||
        root.trim().length === 0 ||
        root.includes('\0')
      ) {
        throw new BoxError(
          'BOX_CONFIG',
          `Box scope "${name}" root must be a non-empty NUL-free path.`
        );
      }
      const resolved = path.resolve(root);
      const dedupKey = caseInsensitive ? resolved.toLowerCase() : resolved;
      if (!roots.has(dedupKey)) roots.set(dedupKey, resolved);
    }
  }
  return [...roots.values()].sort();
}

function insideOutput(target: string, output: string): boolean {
  const relative = path.relative(output, target);
  return (
    relative === '' ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== '..' &&
      !path.isAbsolute(relative))
  );
}

function checkedMs(value: number, label: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    Object.is(value, -0) ||
    value < 0 ||
    value > MAX_WATCH_MS
  ) {
    throw new BoxError(
      'BOX_CONFIG',
      `--${label} must be a whole number of milliseconds from 0 to ${MAX_WATCH_MS}.`
    );
  }
  return value;
}

function matchesWatchedName(names: ReadonlySet<string>, name: string): boolean {
  if (names.has(name)) return true;
  if (process.platform !== 'win32' && process.platform !== 'darwin') {
    return false;
  }
  const lower = name.toLowerCase();
  for (const candidate of names) {
    if (candidate.toLowerCase() === lower) return true;
  }
  return false;
}
