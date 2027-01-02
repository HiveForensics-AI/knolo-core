import { runConfiguredRebuild } from './auto-rebuild.js';

type RebuildSpec = Parameters<typeof runConfiguredRebuild>[0];

type PendingRun = {
  spec: RebuildSpec;
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
};

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROBE_OBJ: object = {};
const NOOP = (): void => {};

type UtilTypes = {
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isNativeError?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
};

const GLOBAL_REF = globalThis as Record<string, unknown>;

const HOST_UTIL_TYPES: UtilTypes | undefined = (() => {
  try {
    const proc = GLOBAL_REF.process as
      { getBuiltinModule?: (id: string) => unknown } | undefined;
    const mod = proc?.getBuiltinModule?.('node:util/types') as
      UtilTypes | undefined;
    return mod && typeof mod.isDate === 'function' ? mod : undefined;
  } catch {
    return undefined;
  }
})();

const OWN_BRAND_SYMBOLS: symbol[] = (() => {
  const syms = new Set<symbol>();
  const sample = (factory: () => unknown): void => {
    try {
      const obj = factory();
      if (obj && typeof obj === 'object') {
        for (const sym of Object.getOwnPropertySymbols(obj)) syms.add(sym);
      }
    } catch {
      // runtime omits this global
    }
  };
  sample(() =>
    typeof GLOBAL_REF.EventTarget === 'function'
      ? new (GLOBAL_REF.EventTarget as new () => object)()
      : null
  );
  sample(() =>
    typeof GLOBAL_REF.Headers === 'function'
      ? new (GLOBAL_REF.Headers as new () => object)()
      : null
  );
  sample(() =>
    typeof GLOBAL_REF.FormData === 'function'
      ? new (GLOBAL_REF.FormData as new () => object)()
      : null
  );
  sample(() =>
    typeof GLOBAL_REF.Response === 'function'
      ? new (GLOBAL_REF.Response as new () => object)()
      : null
  );
  sample(() =>
    typeof GLOBAL_REF.Request === 'function'
      ? new (GLOBAL_REF.Request as new (url: string) => object)(
          'https://example.com'
        )
      : null
  );
  return [...syms];
})();

type BrandProbe = [Function | undefined, unknown[]];

function protoGetter(ctor: unknown, prop: string): Function | undefined {
  try {
    if (typeof ctor !== 'function') return undefined;
    return Object.getOwnPropertyDescriptor(
      (ctor as { prototype?: object }).prototype,
      prop
    )?.get;
  } catch {
    return undefined;
  }
}

function protoMethod(ctor: unknown, prop: string): Function | undefined {
  try {
    if (typeof ctor !== 'function') return undefined;
    const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
    return typeof proto?.[prop] === 'function'
      ? (proto[prop] as Function)
      : undefined;
  } catch {
    return undefined;
  }
}

function intlProbe(
  name: string,
  prop: string = 'resolvedOptions'
): Function | undefined {
  try {
    const intl = GLOBAL_REF.Intl as Record<string, unknown> | undefined;
    const ctor = intl?.[name] as
      { prototype?: Record<string, unknown> } | undefined;
    if (!ctor?.prototype) return undefined;
    if (prop === 'resolvedOptions') {
      return typeof ctor.prototype.resolvedOptions === 'function'
        ? (ctor.prototype.resolvedOptions as Function)
        : undefined;
    }
    return Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get;
  } catch {
    return undefined;
  }
}

const HEADERS_SYMBOL_PROBES: BrandProbe[] = (() => {
  const out: BrandProbe[] = [];
  try {
    const headersProto =
      typeof GLOBAL_REF.Headers === 'function'
        ? (GLOBAL_REF.Headers as { prototype?: object }).prototype
        : undefined;
    if (!headersProto) return out;
    for (const sym of Object.getOwnPropertySymbols(headersProto)) {
      const getter = Object.getOwnPropertyDescriptor(headersProto, sym)?.get;
      if (typeof getter !== 'function') continue;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        out.push([getter, []]);
      }
    }
  } catch {
    // ignore
  }
  return out;
})();

const FALLBACK_JS_PROBES: BrandProbe[] = [
  [Date.prototype.valueOf, []],
  [protoGetter(RegExp, 'source'), []],
  [protoGetter(Map, 'size'), []],
  [protoGetter(Set, 'size'), []],
  [WeakMap.prototype.has, [PROBE_OBJ]],
  [WeakSet.prototype.has, [PROBE_OBJ]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [protoGetter(ArrayBuffer, 'byteLength'), []],
  [protoGetter(GLOBAL_REF.SharedArrayBuffer, 'byteLength'), []],
  [protoGetter(DataView, 'byteLength'), []],
  [Boolean.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [String.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [protoMethod(GLOBAL_REF.BigInt, 'valueOf'), []],
  [OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF((function* () {})()).return, []],
];

const EXTRA_HOST_PROBES: BrandProbe[] = [
  [protoMethod(GLOBAL_REF.WeakRef, 'deref'), []],
  [protoMethod(GLOBAL_REF.FinalizationRegistry, 'unregister'), [PROBE_OBJ]],
  [protoGetter(GLOBAL_REF.DOMException, 'name'), []],
  [protoGetter(GLOBAL_REF.URL, 'href'), []],
  [protoMethod(GLOBAL_REF.URLSearchParams, 'has'), ['']],
  [protoGetter(GLOBAL_REF.AbortSignal, 'aborted'), []],
  [protoGetter(GLOBAL_REF.AbortController, 'signal'), []],
  [protoGetter(GLOBAL_REF.Blob, 'size'), []],
  [protoGetter(GLOBAL_REF.TextEncoder, 'encoding'), []],
  [protoGetter(GLOBAL_REF.TextDecoder, 'encoding'), []],
  [protoGetter(GLOBAL_REF.Event, 'type'), []],
  [
    protoMethod(GLOBAL_REF.EventTarget, 'removeEventListener'),
    ['__knolo_probe__', NOOP],
  ],
  [protoMethod(GLOBAL_REF.Headers, 'has'), ['x']],
  ...HEADERS_SYMBOL_PROBES,
  [protoMethod(GLOBAL_REF.FormData, 'has'), ['x']],
  [protoGetter(GLOBAL_REF.Response, 'status'), []],
  [protoGetter(GLOBAL_REF.Request, 'url'), []],
  [protoGetter(GLOBAL_REF.ReadableStream, 'locked'), []],
  [protoGetter(GLOBAL_REF.WritableStream, 'locked'), []],
  [protoGetter(GLOBAL_REF.TransformStream, 'readable'), []],
  [OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)).next, []],
  [intlProbe('DateTimeFormat'), []],
  [intlProbe('NumberFormat'), []],
  [intlProbe('Collator'), []],
  [intlProbe('PluralRules'), []],
  [intlProbe('RelativeTimeFormat'), []],
  [intlProbe('ListFormat'), []],
  [intlProbe('DisplayNames'), []],
  [intlProbe('Segmenter'), []],
  [intlProbe('Locale', 'baseName'), []],
];

const CLEARED_EXTRA_BRANDS = new WeakSet<object>();

function runProbes(value: object, probes: BrandProbe[]): boolean {
  for (let i = 0; i < probes.length; i += 1) {
    const [method, args] = probes[i];
    if (!method) continue;
    try {
      REFLECT_APPLY(method, value, args);
      return true;
    } catch {
      // not this built-in
    }
  }
  return false;
}

function runProbesWithoutStack(value: object, probes: BrandProbe[]): boolean {
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  if (!limit?.writable) return runProbes(value, probes);
  const target = Error as { stackTraceLimit?: unknown };
  target.stackTraceLimit = 0;
  try {
    return runProbes(value, probes);
  } finally {
    target.stackTraceLimit = limit.value;
  }
}

function hasExoticBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
    if (value === RegExp.prototype) return true;
    if (value instanceof Error) return true;
    if (HAS_OWN(value, Symbol.toStringTag)) return true;
    for (let i = 0; i < OWN_BRAND_SYMBOLS.length; i += 1) {
      if (HAS_OWN(value, OWN_BRAND_SYMBOLS[i])) return true;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (HOST_UTIL_TYPES) {
    try {
      if (HOST_UTIL_TYPES.isPromise?.(value)) {
        try {
          REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
        } catch {
          // ignore
        }
        return true;
      }
      if (
        HOST_UTIL_TYPES.isNativeError?.(value) ||
        HOST_UTIL_TYPES.isDate?.(value) ||
        HOST_UTIL_TYPES.isRegExp?.(value) ||
        HOST_UTIL_TYPES.isMap?.(value) ||
        HOST_UTIL_TYPES.isSet?.(value) ||
        HOST_UTIL_TYPES.isWeakMap?.(value) ||
        HOST_UTIL_TYPES.isWeakSet?.(value) ||
        HOST_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        HOST_UTIL_TYPES.isArrayBufferView?.(value) ||
        HOST_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        HOST_UTIL_TYPES.isArgumentsObject?.(value) ||
        HOST_UTIL_TYPES.isGeneratorObject?.(value) ||
        HOST_UTIL_TYPES.isMapIterator?.(value) ||
        HOST_UTIL_TYPES.isSetIterator?.(value) ||
        HOST_UTIL_TYPES.isExternal?.(value) ||
        HOST_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        HOST_UTIL_TYPES.isKeyObject?.(value) ||
        HOST_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
    const cacheable = HOST_UTIL_TYPES.isProxy?.(value) === false;
    if (cacheable && WEAK_SET_HAS.call(CLEARED_EXTRA_BRANDS, value)) {
      return false;
    }
    if (runProbesWithoutStack(value, EXTRA_HOST_PROBES)) return true;
    if (cacheable) WEAK_SET_ADD.call(CLEARED_EXTRA_BRANDS, value);
    return false;
  }
  return (
    runProbesWithoutStack(value, FALLBACK_JS_PROBES) ||
    runProbesWithoutStack(value, EXTRA_HOST_PROBES)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  if (hasExoticBrand(value)) return false;
  try {
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function cloneSpec(spec: RebuildSpec): RebuildSpec {
  if (!isPlainRecord(spec)) {
    throw new TypeError('Rebuild spec must be a plain object.');
  }

  let command: unknown;
  let rawArgs: unknown;
  let timeoutMs: unknown;
  try {
    command = HAS_OWN(spec, 'command') ? spec.command : undefined;
    rawArgs = HAS_OWN(spec, 'args') ? spec.args : undefined;
    timeoutMs = HAS_OWN(spec, 'timeoutMs') ? spec.timeoutMs : undefined;
  } catch {
    throw new TypeError('Rebuild spec properties could not be read.');
  }

  if (typeof command !== 'string') {
    throw new TypeError('Rebuild spec command must be a string.');
  }
  let argsIsArray = false;
  try {
    argsIsArray = ARRAY_IS_ARRAY(rawArgs);
  } catch {
    argsIsArray = false;
  }
  if (!argsIsArray) {
    throw new TypeError('Rebuild spec args must be an array.');
  }
  const argsArr = rawArgs as unknown[];
  let len: unknown;
  try {
    len = argsArr.length;
  } catch {
    throw new TypeError('Rebuild spec args must be a dense array.');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError('Rebuild spec args must be a dense array.');
  }
  if (len > 0) {
    let hasEndpoints = false;
    try {
      hasEndpoints =
        HAS_OWN(argsArr, 0) &&
        HAS_OWN(argsArr, len - 1) &&
        (len <= 2 || HAS_OWN(argsArr, len >>> 1));
    } catch {
      throw new TypeError('Rebuild spec args must be a dense array.');
    }
    if (!hasEndpoints) {
      throw new TypeError('Rebuild spec args must not be sparse.');
    }
  }
  const args: string[] = [];
  for (let i = 0; i < len; i += 1) {
    let present = false;
    let entry: unknown;
    try {
      present = HAS_OWN(argsArr, i);
      if (present) entry = argsArr[i];
    } catch {
      throw new TypeError('Rebuild spec args could not be read.');
    }
    if (!present) {
      throw new TypeError('Rebuild spec args must not be sparse.');
    }
    if (typeof entry !== 'string') {
      throw new TypeError('Rebuild spec args entries must be strings.');
    }
    args.push(entry);
  }
  let endLen: unknown;
  try {
    endLen = argsArr.length;
  } catch {
    throw new TypeError('Rebuild spec args length could not be read.');
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError('Rebuild spec args length mutated during snapshot.');
  }
  return {
    command,
    args,
    ...(timeoutMs !== undefined ? { timeoutMs: timeoutMs as number } : {}),
  };
}

function sameSpec(left: RebuildSpec, right: RebuildSpec): boolean {
  return (
    left.command === right.command &&
    Object.is(left.timeoutMs, right.timeoutMs) &&
    left.args.length === right.args.length &&
    left.args.every((arg, index) => arg === right.args[index])
  );
}

// Tool calls that arrive while a rebuild is running wait for that run
// instead of starting another process that writes the same image.
// If the configured rebuild spec changes while a run is in flight, the latest
// updated spec is queued to run sequentially once the active run settles.
export function createRebuildRunner(
  run: (spec: RebuildSpec) => Promise<void> = runConfiguredRebuild
): (spec: RebuildSpec) => Promise<void> {
  if (typeof run !== 'function') {
    throw new TypeError('Rebuild runner callback must be a function.');
  }
  let activeSpec: RebuildSpec | undefined;
  let running: Promise<void> | undefined;
  let pending: PendingRun | undefined;

  function launch(spec: RebuildSpec): Promise<void> {
    activeSpec = spec;
    let current: Promise<void>;
    try {
      current = Promise.resolve(run(spec));
    } catch (error) {
      current = Promise.reject(error);
    }
    const tracked = current.finally(() => {
      if (running === current) {
        running = undefined;
        activeSpec = undefined;
      }
      if (pending) {
        const next = pending;
        pending = undefined;
        launch(next.spec).then(next.resolve, next.reject);
      }
    });
    // Prevent an unhandled rejection on the internal continuation when the
    // caller awaits `current` directly or when a queued spec follows a failure.
    tracked.catch(() => {});
    running = current;
    return current;
  }

  return (spec) => {
    let snapshot: RebuildSpec;
    try {
      snapshot = cloneSpec(spec);
    } catch (error) {
      return Promise.reject(error);
    }
    if (!running) {
      return launch(snapshot);
    }
    if (!pending && activeSpec && sameSpec(activeSpec, snapshot)) {
      return running;
    }
    if (pending) {
      pending.spec = snapshot;
      return pending.promise;
    }
    let resolve!: () => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    pending = { spec: snapshot, promise, resolve, reject };
    return promise;
  };
}
