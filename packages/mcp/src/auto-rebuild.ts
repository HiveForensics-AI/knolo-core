import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { types as utilTypes } from 'node:util';

export const DEFAULT_REBUILD_TIMEOUT_MS = 60_000;
export const MAX_REBUILD_TIMEOUT_MS = 600_000;
// How long a timed-out hook may take to die after it is killed. It bounds
// the wait if the kill itself hangs; a normal kill finishes far sooner.
export const REBUILD_KILL_GRACE_MS = 5_000;

export type RebuildSpec = {
  command: string;
  args?: readonly string[];
  cwd?: string;
  timeoutMs?: number;
};

export type RebuildSpawnTarget = {
  command: string;
  args: string[];
  windowsVerbatimArguments?: boolean;
};

const WINDOWS = process.platform === 'win32';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};
const CLEARED_PROBES = new WeakSet<object>();

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;

function handlePromiseRejection(value: object): void {
  try {
    const derived = REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]) as
      Promise<unknown> | undefined;
    if (derived && typeof derived.catch === 'function') {
      derived.catch(NOOP);
    }
  } catch {
    // Ignore if receiver is not a native Promise.
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (utilTypes.isPromise(value)) {
      handlePromiseRejection(value);
      return true;
    }
    if (
      utilTypes.isAnyArrayBuffer(value) ||
      utilTypes.isBoxedPrimitive(value) ||
      utilTypes.isDate(value) ||
      utilTypes.isMap(value) ||
      utilTypes.isRegExp(value) ||
      utilTypes.isSet(value) ||
      utilTypes.isWeakMap(value) ||
      utilTypes.isWeakSet(value) ||
      utilTypes.isNativeError(value) ||
      utilTypes.isArgumentsObject(value) ||
      utilTypes.isModuleNamespaceObject(value) ||
      utilTypes.isGeneratorObject(value) ||
      utilTypes.isExternal(value) ||
      utilTypes.isMapIterator(value) ||
      utilTypes.isSetIterator(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (Symbol.toStringTag in value) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (WEAK_SET_HAS.call(CLEARED_PROBES, value)) return false;
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const target = Error as { stackTraceLimit?: unknown };
  const restore = Boolean(limit?.writable);
  if (restore) {
    target.stackTraceLimit = 0;
  }
  try {
    if (WEAK_REF_DEREF) {
      try {
        REFLECT_APPLY(WEAK_REF_DEREF, value, []);
        return true;
      } catch {
        // not WeakRef
      }
    }
    if (FINALIZATION_REGISTRY_UNREGISTER) {
      try {
        REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
        return true;
      } catch {
        // not FinalizationRegistry
      }
    }
    if (URL_HREF) {
      try {
        REFLECT_APPLY(URL_HREF, value, []);
        return true;
      } catch {
        // not URL
      }
    }
    if (URL_SEARCH_PARAMS_HAS) {
      try {
        REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
        return true;
      } catch {
        // not URLSearchParams
      }
    }
  } finally {
    if (restore) {
      target.stackTraceLimit = limit?.value;
    }
  }
  WEAK_SET_ADD.call(CLEARED_PROBES, value);
  return false;
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function isAccessibleObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || isArraySafe(value)) return false;
  try {
    OBJ_GET_PROTOTYPE_OF(value);
    return true;
  } catch {
    return false;
  }
}

function readOwnField(
  record: object,
  key: PropertyKey
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) {
      return { ok: true, present: false, value: undefined };
    }
    return {
      ok: true,
      present: true,
      value: (record as Record<PropertyKey, unknown>)[key],
    };
  } catch {
    return { ok: false };
  }
}

function readDenseStringArgs(
  rawArgs: unknown,
  nonArrayMsg: string,
  entryMsg: string,
  rejectNul: boolean
): string[] {
  if (!isArraySafe(rawArgs)) {
    throw new Error(nonArrayMsg);
  }
  let len: unknown;
  try {
    len = rawArgs.length;
  } catch {
    throw new Error(nonArrayMsg);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error(nonArrayMsg);
  }
  if (len > 0) {
    let hasFirst = false;
    let hasLast = false;
    try {
      hasFirst = REFLECT_APPLY(HAS_OWN, rawArgs, [0]);
      hasLast = REFLECT_APPLY(HAS_OWN, rawArgs, [len - 1]);
    } catch {
      throw new Error(entryMsg);
    }
    if (!hasFirst || !hasLast) {
      throw new Error(entryMsg);
    }
  }
  const out: string[] = [];
  for (let i = 0; i < len; i += 1) {
    let curLen: unknown;
    let present = false;
    let item: unknown;
    let afterLen: unknown;
    try {
      curLen = rawArgs.length;
      if (!Object.is(curLen, len)) {
        throw new Error(entryMsg);
      }
      present = REFLECT_APPLY(HAS_OWN, rawArgs, [i]);
      if (!present) {
        throw new Error(entryMsg);
      }
      item = rawArgs[i];
      afterLen = rawArgs.length;
    } catch {
      throw new Error(entryMsg);
    }
    if (!Object.is(afterLen, len)) {
      throw new Error(entryMsg);
    }
    if (typeof item !== 'string' || (rejectNul && item.includes('\0'))) {
      throw new Error(entryMsg);
    }
    out.push(item);
  }
  let endLen: unknown;
  try {
    endLen = rawArgs.length;
  } catch {
    throw new Error(entryMsg);
  }
  if (!Object.is(endLen, len)) {
    throw new Error(entryMsg);
  }
  return out;
}

function readEnvString(
  env: NodeJS.ProcessEnv | undefined,
  key: string
): string | undefined {
  if (!isAccessibleObject(env)) return undefined;
  try {
    const value = env[key];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

function windowsComspec(env: NodeJS.ProcessEnv): string {
  return (
    readEnvString(env, 'ComSpec') ||
    readEnvString(env, 'COMSPEC') ||
    path.win32.join(
      readEnvString(env, 'SystemRoot') ||
        readEnvString(env, 'SYSTEMROOT') ||
        'C:\\Windows',
      'System32',
      'cmd.exe'
    )
  );
}

function quoteForCmd(value: string): string {
  if (value.length === 0) return '""';
  if (!/[\s&|<>^()!%,;=]/u.test(value)) return value;
  // Double trailing backslashes (and backslashes before inserted quotes around %)
  // so Win32 CommandLineToArgvW does not treat them as escaping the closing quote,
  // and isolate literal % outside quotes with ^% so cmd /c does not expand %VAR%.
  const escaped = value
    .replace(/(\\+)$/u, '$1$1')
    .replace(/(\\+)(?=%)/gu, '$1$1')
    .replace(/%/gu, '"^%"');
  return `"${escaped}"`;
}

export function resolveRebuildSpawn(
  spec: Pick<RebuildSpec, 'command' | 'args'>,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env
): RebuildSpawnTarget {
  if (!isPlainRecord(spec)) {
    throw new Error('Rebuild spec must be an object with command and args.');
  }
  const cmdField = readOwnField(spec, 'command');
  const argsField = readOwnField(spec, 'args');
  if (!cmdField.ok || !argsField.ok) {
    throw new Error('Rebuild spec must be an object with command and args.');
  }
  const command = cmdField.value;
  if (typeof command !== 'string') {
    throw new Error(
      'Rebuild spec must have a string command and string args array.'
    );
  }
  const args = readDenseStringArgs(
    argsField.value,
    'Rebuild spec must have a string command and string args array.',
    'Rebuild spec args must be a dense string array.',
    false
  );
  if (platform === 'win32' && /\.(?:cmd|bat)$/iu.test(command)) {
    if (
      /[\r\n\0"]/u.test(command) ||
      args.some((arg) => /[\r\n\0"]/u.test(arg))
    ) {
      throw new Error(
        'Windows batch rebuild hooks cannot contain CR, LF, or NUL bytes or double-quote characters.'
      );
    }
    const line = [quoteForCmd(command), ...args.map(quoteForCmd)].join(' ');
    return {
      command: windowsComspec(env),
      // cmd /s /c strips the first and last quote around the command line,
      // so wrapping the joined line preserves quoting for paths with spaces.
      args: ['/d', '/s', '/c', `"${line}"`],
      windowsVerbatimArguments: true,
    };
  }
  return { command, args };
}

function resolveRebuildTimeoutMs(raw: unknown): number {
  if (raw === undefined) return DEFAULT_REBUILD_TIMEOUT_MS;
  if (
    typeof raw !== 'number' ||
    !Number.isFinite(raw) ||
    raw <= 0 ||
    Object.is(raw, -0)
  ) {
    throw new Error(
      `Rebuild timeoutMs must be a positive finite number up to ${MAX_REBUILD_TIMEOUT_MS}.`
    );
  }
  return Math.min(Math.trunc(raw) || 1, MAX_REBUILD_TIMEOUT_MS);
}

// Validates spec up front and runs the rebuild hook quietly, resolving on exit,
// synchronous/asynchronous spawn errors, or timeout while killing hung trees.
export function runConfiguredRebuild(spec: RebuildSpec): Promise<void> {
  if (!isPlainRecord(spec)) {
    return Promise.reject(
      new Error('Rebuild spec must be an object with an own command.')
    );
  }
  const cmdField = readOwnField(spec, 'command');
  if (!cmdField.ok) {
    return Promise.reject(new Error('Rebuild spec must be an object.'));
  }
  const command = cmdField.value;
  if (
    typeof command !== 'string' ||
    !command.trim() ||
    command.includes('\0')
  ) {
    return Promise.reject(
      new Error('Rebuild command must be a non-empty string without NUL bytes.')
    );
  }
  const argsField = readOwnField(spec, 'args');
  if (!argsField.ok) {
    return Promise.reject(new Error('Rebuild spec must be an object.'));
  }
  let args: string[] = [];
  if (argsField.present && argsField.value !== undefined) {
    try {
      args = readDenseStringArgs(
        argsField.value,
        'Rebuild args must be an array of strings.',
        'Rebuild args must contain only strings without NUL bytes.',
        true
      );
    } catch (error) {
      return Promise.reject(error);
    }
  }
  const cwdField = readOwnField(spec, 'cwd');
  if (!cwdField.ok) {
    return Promise.reject(new Error('Rebuild spec must be an object.'));
  }
  const cwd = cwdField.value;
  if (
    cwd !== undefined &&
    (typeof cwd !== 'string' || !cwd.trim() || cwd.includes('\0'))
  ) {
    return Promise.reject(
      new Error('Rebuild cwd must be a non-empty string without NUL bytes.')
    );
  }
  const timeoutField = readOwnField(spec, 'timeoutMs');
  if (!timeoutField.ok) {
    return Promise.reject(new Error('Rebuild spec must be an object.'));
  }
  let timeoutMs: number;
  try {
    timeoutMs = resolveRebuildTimeoutMs(timeoutField.value);
  } catch (error) {
    return Promise.reject(error);
  }

  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let childDone = false;
    let killDone = false;
    let grace: ReturnType<typeof setTimeout> | undefined;
    let child: ChildProcess;
    try {
      const target = resolveRebuildSpawn({ command, args });
      // On POSIX the hook leads its own process group, so a timeout also kills
      // the processes it started (npm run, npx) and none of them can write the
      // image after the call has moved on.
      child = spawn(target.command, target.args, {
        cwd,
        stdio: 'ignore',
        detached: !WINDOWS,
        windowsHide: true,
        ...(target.windowsVerbatimArguments
          ? { windowsVerbatimArguments: true }
          : {}),
      });
    } catch {
      resolve();
      return;
    }
    // After a timeout, wait until the kill has finished and the hook has
    // exited. Resolving earlier lets the caller refresh, and the runner start
    // the next rebuild, while the killed hook can still write the image.
    const timer = setTimeout(() => {
      timedOut = true;
      grace = setTimeout(finish, REBUILD_KILL_GRACE_MS);
      grace.unref?.();
      killTree(child, () => {
        killDone = true;
        if (childDone) finish();
      });
    }, timeoutMs);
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

function safeKillChild(child: ChildProcess): void {
  try {
    child.kill('SIGKILL');
  } catch {
    // Process already exited or cannot be signaled.
  }
}

function killTree(child: ChildProcess, done: () => void): void {
  let called = false;
  const finishKill = () => {
    if (called) return;
    called = true;
    done();
  };
  const pid = child.pid;
  if (pid === undefined) {
    finishKill();
    return;
  }
  if (WINDOWS) {
    // taskkill runs asynchronously. The tree is gone only once it exits.
    try {
      const taskkill = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
      taskkill.once('error', () => {
        safeKillChild(child);
        finishKill();
      });
      taskkill.once('close', finishKill);
    } catch {
      safeKillChild(child);
      finishKill();
    }
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    safeKillChild(child);
  }
  finishKill();
}
