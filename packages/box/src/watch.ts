import { watch, type FSWatcher } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { types } from 'node:util';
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
  options?: BoxWatchOptions
): Promise<void> {
  let opts: Record<string, unknown>;
  if (options === undefined) {
    opts = {};
  } else if (isPlainNonArrayObject(options)) {
    opts = options;
  } else {
    throw new BoxError('BOX_CONFIG', 'Box watch options must be an object.');
  }
  const debounceRead = readOwnSafe(opts, 'debounceMs');
  if (!debounceRead.ok) {
    throw new BoxError('BOX_CONFIG', 'Box watch options could not be read.');
  }
  const debounceMs = checkedMs(
    (debounceRead.value === undefined
      ? DEFAULT_WATCH_DEBOUNCE_MS
      : debounceRead.value) as number,
    'debounce'
  );
  const intervalRead = readOwnSafe(opts, 'intervalMs');
  if (!intervalRead.ok) {
    throw new BoxError('BOX_CONFIG', 'Box watch options could not be read.');
  }
  const intervalMs = checkedMs(
    (intervalRead.value === undefined
      ? DEFAULT_WATCH_INTERVAL_MS
      : intervalRead.value) as number,
    'interval'
  );
  const signalRead = readOwnSafe(opts, 'signal');
  if (!signalRead.ok) {
    throw new BoxError('BOX_CONFIG', 'Box watch options could not be read.');
  }
  let signal: AbortSignal | undefined;
  let signalAddListener:
    | ((
        type: string,
        listener: () => void,
        options?: { once?: boolean }
      ) => void)
    | undefined;
  let signalRemoveListener:
    ((type: string, listener: () => void) => void) | undefined;
  if (signalRead.value !== undefined) {
    const rawSignal = signalRead.value;
    if (!rawSignal || typeof rawSignal !== 'object') {
      throw new BoxError(
        'BOX_CONFIG',
        'Box watch signal must be an AbortSignal.'
      );
    }
    let aborted: unknown;
    let addListener: unknown;
    let removeListener: unknown;
    try {
      aborted = (rawSignal as { aborted?: unknown }).aborted;
      addListener = (rawSignal as { addEventListener?: unknown })
        .addEventListener;
      removeListener = (rawSignal as { removeEventListener?: unknown })
        .removeEventListener;
    } catch {
      throw new BoxError('BOX_CONFIG', 'Box watch signal could not be read.');
    }
    if (
      typeof aborted !== 'boolean' ||
      typeof addListener !== 'function' ||
      typeof removeListener !== 'function'
    ) {
      throw new BoxError(
        'BOX_CONFIG',
        'Box watch signal must be an AbortSignal.'
      );
    }
    if (aborted) return;
    signal = rawSignal as AbortSignal;
    signalAddListener = addListener as typeof signalAddListener;
    signalRemoveListener = removeListener as typeof signalRemoveListener;
  }

  const onLogRead = readOwnSafe(opts, 'onLog');
  if (!onLogRead.ok) {
    throw new BoxError('BOX_CONFIG', 'Box watch options could not be read.');
  }
  if (onLogRead.value !== undefined && typeof onLogRead.value !== 'function') {
    throw new BoxError('BOX_CONFIG', 'Box watch onLog must be a function.');
  }
  const rawLog =
    (onLogRead.value as ((line: string) => void) | undefined) ??
    (() => undefined);
  const log = (line: string): void => {
    try {
      rawLog(line);
    } catch {
      // Never let a failing logger turn a background watch tick into an unhandled rejection.
    }
  };
  const nowRead = readOwnSafe(opts, 'now');
  if (!nowRead.ok) {
    throw new BoxError('BOX_CONFIG', 'Box watch options could not be read.');
  }
  if (nowRead.value !== undefined && typeof nowRead.value !== 'function') {
    throw new BoxError('BOX_CONFIG', 'Box watch now must be a function.');
  }
  const now = (nowRead.value as (() => Date) | undefined) ?? (() => new Date());
  const onRebuildRead = readOwnSafe(opts, 'onRebuild');
  if (!onRebuildRead.ok) {
    throw new BoxError('BOX_CONFIG', 'Box watch options could not be read.');
  }
  if (
    onRebuildRead.value !== undefined &&
    typeof onRebuildRead.value !== 'function'
  ) {
    throw new BoxError('BOX_CONFIG', 'Box watch onRebuild must be a function.');
  }
  const onRebuild = onRebuildRead.value as
    ((event: BoxRebuild) => void) | undefined;
  const roots = watchRoots(config);
  const outputRead = readOwnSafe(config as unknown as object, 'output');
  if (
    !outputRead.ok ||
    typeof outputRead.value !== 'string' ||
    outputRead.value.trim().length === 0 ||
    outputRead.value.includes('\0')
  ) {
    throw new BoxError(
      'BOX_CONFIG',
      'Box config output must be a non-empty NUL-free path.'
    );
  }
  const output = path.resolve(outputRead.value);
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
  if (signal && signalAddListener) {
    try {
      REFLECT_APPLY(signalAddListener, signal, [
        'abort',
        onAbort,
        { once: true },
      ]);
    } catch {
      throw new BoxError(
        'BOX_CONFIG',
        'Box watch signal could not be observed.'
      );
    }
  }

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
            onRebuild?.(result);
          }
        } catch (error) {
          log(`check failed: ${safeErrorMessage(error, 'unknown error')}`);
          // Keep a contended check pending even when interval polling is off.
          // schedule() also respects shutdown and the configured debounce.
          if (isBoxBusyError(error)) schedule();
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
      if (!signal || !signalAddListener) return;
      let alreadyAborted = false;
      try {
        alreadyAborted = Boolean(signal.aborted);
      } catch {
        return resolve();
      }
      if (closed || alreadyAborted) return resolve();
      try {
        REFLECT_APPLY(signalAddListener, signal, [
          'abort',
          () => resolve(),
          { once: true },
        ]);
      } catch {
        resolve();
      }
    });
  } finally {
    if (signal && signalRemoveListener) {
      try {
        REFLECT_APPLY(signalRemoveListener, signal, ['abort', onAbort]);
      } catch {
        // Ignore teardown failures on a mutated or revoked AbortSignal.
      }
    }
    onAbort();
    await running;
    closeWatchers();
  }
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = (
  OBJ_GET_PROTO([][Symbol.iterator]()) as { next?: () => unknown } | null
)?.next;
const STRING_ITER_NEXT = (
  OBJ_GET_PROTO(''[Symbol.iterator]()) as { next?: () => unknown } | null
)?.next;
const REGEXP_ITER_NEXT = (
  OBJ_GET_PROTO('a'.matchAll(/a/g)) as { next?: () => unknown } | null
)?.next;
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: object }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: unknown[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [{}]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
];

function safeErrorMessage(error: unknown, fallback: string): string {
  try {
    if (
      error instanceof Error ||
      (error && typeof error === 'object' && types.isNativeError(error))
    ) {
      const msg = (error as { message?: unknown }).message;
      if (typeof msg === 'string' && msg.length > 0) return msg;
    }
  } catch {
    // Fall through to safe fallback.
  }
  return fallback;
}

function isBoxBusyError(error: unknown): boolean {
  try {
    return error instanceof BoxError && error.code === 'BOX_BUSY';
  } catch {
    return false;
  }
}

function hasExoticBrand(value: object): boolean {
  try {
    if (
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isGeneratorObject(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function readOwnSafe(
  target: object,
  key: PropertyKey
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    const present = REFLECT_APPLY(HAS_OWN, target, [key]) as boolean;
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
    if (ARRAY_IS_ARRAY(value)) return false;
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
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box scope "${name}" roots must be an array of paths.`
      );
    }
    if (len > 0) {
      let hasEnds = false;
      try {
        hasEnds =
          (REFLECT_APPLY(HAS_OWN, scopeRoots, [0]) as boolean) &&
          (REFLECT_APPLY(HAS_OWN, scopeRoots, [len - 1]) as boolean);
      } catch {
        throw new BoxError(
          'BOX_CONFIG',
          `Box scope "${name}" roots must not be sparse.`
        );
      }
      if (!hasEnds) {
        throw new BoxError(
          'BOX_CONFIG',
          `Box scope "${name}" roots must not be sparse.`
        );
      }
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
    let afterLen: number;
    try {
      afterLen = scopeRoots.length;
    } catch {
      throw new BoxError(
        'BOX_CONFIG',
        `Box scope "${name}" roots mutated during read.`
      );
    }
    if (afterLen !== len) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box scope "${name}" roots mutated during read.`
      );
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
