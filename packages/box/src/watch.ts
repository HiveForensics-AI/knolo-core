import { watch, type FSWatcher } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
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
  if (!isRecordObject(options)) {
    throw new BoxError('BOX_CONFIG', 'watchBox options must be an object.');
  }
  const optRecord = options;
  const rawDebounce = ownField(optRecord, 'debounceMs');
  const rawInterval = ownField(optRecord, 'intervalMs');
  const rawSignal = ownField(optRecord, 'signal');
  const rawOnRebuild = ownField(optRecord, 'onRebuild');
  const rawOnLog = ownField(optRecord, 'onLog');
  const rawNow = ownField(optRecord, 'now');

  const debounceMs = checkedMs(
    rawDebounce === undefined ? DEFAULT_WATCH_DEBOUNCE_MS : rawDebounce,
    'debounce'
  );
  const intervalMs = checkedMs(
    rawInterval === undefined ? DEFAULT_WATCH_INTERVAL_MS : rawInterval,
    'interval'
  );
  if (rawSignal !== undefined && !isAbortSignalLike(rawSignal)) {
    throw new BoxError('BOX_CONFIG', 'watchBox signal must be an AbortSignal.');
  }
  if (rawOnRebuild !== undefined && typeof rawOnRebuild !== 'function') {
    throw new BoxError('BOX_CONFIG', 'watchBox onRebuild must be a function.');
  }
  if (rawOnLog !== undefined && typeof rawOnLog !== 'function') {
    throw new BoxError('BOX_CONFIG', 'watchBox onLog must be a function.');
  }
  if (rawNow !== undefined && typeof rawNow !== 'function') {
    throw new BoxError('BOX_CONFIG', 'watchBox now must be a function.');
  }

  const { watchedConfig, output, roots } = snapshotWatchConfig(config);
  const signal = rawSignal as AbortSignal | undefined;
  if (signal?.aborted) return;

  const logFn =
    (rawOnLog as ((line: string) => void) | undefined) ?? (() => undefined);
  const onRebuildFn = rawOnRebuild as ((event: BoxRebuild) => void) | undefined;
  const now = (rawNow as (() => Date) | undefined) ?? (() => new Date());
  const safeLog = (line: string): void => {
    try {
      logFn(line);
    } catch {
      // Never let a logging callback terminate background watching.
    }
  };
  const safeOnRebuild = (event: BoxRebuild): void => {
    if (!onRebuildFn) return;
    try {
      onRebuildFn(event);
    } catch {
      // Isolate callback failures from the watch loop.
    }
  };

  type WatchedDirectory = { watcher: FSWatcher; dev: bigint; ino: bigint };
  const watchers = new Map<string, WatchedDirectory>();
  const parentWatchers = new Map<string, WatchedDirectory>();
  const parentNames = new Map<string, Set<string>>();
  for (const root of roots) {
    const parent = path.dirname(root);
    if (parent === root) continue;
    const names = parentNames.get(parent) ?? new Set<string>();
    names.add(path.basename(root));
    parentNames.set(parent, names);
  }
  let canonicalOutput = output;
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
          const result = await rebuildChanged(watchedConfig, now());
          if (result) {
            safeLog(
              result.ok
                ? `rebuilt ${result.scopes.join(', ')}`
                : `rebuild of ${result.scopes.join(', ')} failed: ${result.reason}`
            );
            safeOnRebuild(result);
          }
        } catch (error) {
          safeLog(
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
      info = await stat(root, { bigint: true });
      if (!info.isDirectory()) throw new Error('not a directory');
    } catch {
      previous?.watcher.close();
      if (handles.get(root) === previous) handles.delete(root);
      return;
    }
    if (closed || (!names && recursiveUnsupported)) return;
    // fs.watch follows the old directory after a rename on inode-based hosts.
    // Reattach when the configured path now identifies a different directory,
    // or if the previous watcher detached while stat() was in flight.
    if (
      previous &&
      handles.get(root) === previous &&
      previous.dev === info.dev &&
      previous.ino === info.ino
    ) {
      return;
    }
    const realRoot = !names ? await realpath(root).catch(() => root) : root;
    if (closed || (!names && recursiveUnsupported)) return;
    previous?.watcher.close();
    if (handles.get(root) === previous) handles.delete(root);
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
        safeLog(
          'recursive watch is not available here; using the interval only'
        );
        return;
      }
      safeLog(`cannot watch ${root}`);
      return;
    }
    if (closed) {
      watcher.close();
      return;
    }
    const entry = { watcher, dev: info.dev, ino: info.ino };
    handles.set(root, entry);
    let detached = false;
    const detach = (): void => {
      if (detached) return;
      detached = true;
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
      if (name) {
        const eventName = String(name);
        if (
          insideOutput(path.resolve(root, eventName), output) ||
          insideOutput(path.resolve(realRoot, eventName), canonicalOutput)
        ) {
          return;
        }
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
    canonicalOutput = await canonicalPath(output);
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
    safeLog(
      `watching ${watchers.size} of ${roots.length} root${roots.length === 1 ? '' : 's'}` +
        (intervalMs > 0 ? `, checking every ${intervalMs} ms` : '')
    );
    if (roots.length === 0) {
      safeLog('no scope has a root; add roots to the box config');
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

export function watchRoots(config: BoxConfig): string[] {
  return snapshotWatchScopes(config).roots;
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function isValidPathString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !value.includes('\0')
  );
}

function isAbortSignalLike(value: unknown): value is AbortSignal {
  if (!value || typeof value !== 'object') return false;
  try {
    const sig = value as Partial<AbortSignal>;
    return (
      typeof sig.aborted === 'boolean' &&
      typeof sig.addEventListener === 'function' &&
      typeof sig.removeEventListener === 'function'
    );
  } catch {
    return false;
  }
}

function snapshotWatchScopes(config: unknown): {
  scopes: BoxConfig['scopes'];
  roots: string[];
} {
  if (!isRecordObject(config)) {
    throw new BoxError('BOX_CONFIG', 'Box config must be an object.');
  }
  const cfg = config;
  const rawScopes = ownField(cfg, 'scopes');
  if (!isRecordObject(rawScopes)) {
    throw new BoxError('BOX_CONFIG', 'Box config scopes must be an object.');
  }
  const scopesRec = rawScopes;
  const copiedScopes = {} as BoxConfig['scopes'];
  const uniqueRoots = new Set<string>();
  for (const name of SCOPE_NAMES) {
    const entry = ownField(scopesRec, name);
    if (!isRecordObject(entry)) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box config scope ${name} must be an object.`
      );
    }
    const rawRoots = ownField(entry, 'roots');
    if (!isArraySafe(rawRoots)) {
      throw new BoxError(
        'BOX_CONFIG',
        `Box config scope ${name}.roots must be an array.`
      );
    }
    const copiedRoots: string[] = [];
    for (let i = 0; i < rawRoots.length; i += 1) {
      if (!Object.hasOwn(rawRoots, i)) {
        throw new BoxError(
          'BOX_CONFIG',
          `Box config scope ${name}.roots must contain non-empty paths.`
        );
      }
      const rootEntry = rawRoots[i];
      if (!isValidPathString(rootEntry)) {
        throw new BoxError(
          'BOX_CONFIG',
          `Box config scope ${name}.roots must contain non-empty paths.`
        );
      }
      copiedRoots.push(rootEntry);
      uniqueRoots.add(path.resolve(rootEntry));
    }
    copiedScopes[name] = { roots: copiedRoots };
  }
  return { scopes: copiedScopes, roots: [...uniqueRoots].sort() };
}

function snapshotWatchConfig(config: BoxConfig): {
  watchedConfig: BoxConfig;
  output: string;
  roots: string[];
} {
  const { scopes, roots } = snapshotWatchScopes(config);
  const cfg = config as unknown as Record<string, unknown>;
  const rawOutput = ownField(cfg, 'output');
  if (!isValidPathString(rawOutput)) {
    throw new BoxError(
      'BOX_CONFIG',
      'Box config output must be a non-empty path.'
    );
  }
  const watchedConfig: BoxConfig = {
    ...config,
    output: rawOutput,
    scopes,
  };
  return {
    watchedConfig,
    output: path.resolve(rawOutput),
    roots,
  };
}

async function canonicalPath(target: string): Promise<string> {
  let current = path.resolve(target);
  const tail: string[] = [];
  for (;;) {
    try {
      const real = await realpath(current);
      return tail.length > 0 ? path.join(real, ...tail.reverse()) : real;
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? (error as NodeJS.ErrnoException).code
          : undefined;
      if (code !== 'ENOENT') {
        return path.resolve(target);
      }
      const parent = path.dirname(current);
      if (parent === current) {
        return tail.length > 0
          ? path.join(current, ...tail.reverse())
          : current;
      }
      tail.push(path.basename(current));
      current = parent;
    }
  }
}

function insideOutput(target: string, output: string): boolean {
  const caseInsensitive =
    process.platform === 'win32' || process.platform === 'darwin';
  const left = caseInsensitive ? output.toLowerCase() : output;
  const right = caseInsensitive ? target.toLowerCase() : target;
  const relative = path.relative(left, right);
  return (
    relative === '' ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== '..' &&
      !path.isAbsolute(relative))
  );
}

function checkedMs(value: unknown, label: string): number {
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
