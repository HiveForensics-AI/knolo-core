export type ToolId = string;

export interface ToolCallV1 {
  type: 'tool_call';
  callId: string;
  tool: ToolId;
  args: Record<string, unknown>;
}

export interface ToolResultErrorV1 {
  message: string;
  code?: string;
  details?: unknown;
}

export interface ToolResultV1 {
  type: 'tool_result';
  callId: string;
  tool: ToolId;
  ok: boolean;
  output?: unknown;
  error?: ToolResultErrorV1;
}

export interface ToolSpecV1 {
  id: ToolId;
  description?: string;
  jsonSchema?: unknown;
}

interface NodeUtilTypes {
  isNativeError(value: unknown): boolean;
  isDate(value: unknown): boolean;
  isMap(value: unknown): boolean;
  isSet(value: unknown): boolean;
  isRegExp(value: unknown): boolean;
  isPromise(value: unknown): boolean;
  isWeakMap(value: unknown): boolean;
  isWeakSet(value: unknown): boolean;
  isBoxedPrimitive(value: unknown): boolean;
  isArrayBuffer(value: unknown): boolean;
  isSharedArrayBuffer(value: unknown): boolean;
  isDataView(value: unknown): boolean;
  isTypedArray(value: unknown): boolean;
  isArgumentsObject(value: unknown): boolean;
  isGeneratorObject(value: unknown): boolean;
  isMapIterator(value: unknown): boolean;
  isSetIterator(value: unknown): boolean;
  isModuleNamespaceObject(value: unknown): boolean;
  isExternal(value: unknown): boolean;
  isKeyObject?(value: unknown): boolean;
  isCryptoKey?(value: unknown): boolean;
  isProxy?(value: unknown): boolean;
}

const IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_GET_OWN_DESC = Object.getOwnPropertyDescriptor;
const OBJ_GET_OWN_SYMS = Object.getOwnPropertySymbols;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const NOOP = (): void => {};
const PROBE_TOKEN: object = {};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (
            id: string
          ) => { types?: NodeUtilTypes } | undefined;
        };
      }
    ).process;
    if (proc && typeof proc.getBuiltinModule === 'function') {
      return proc.getBuiltinModule('node:util')?.types;
    }
  } catch {
    // Non-Node or Node 20 runtime without process.getBuiltinModule.
  }
  return undefined;
})();

const HOST_BRAND_SYMBOLS: readonly symbol[] = (() => {
  const g = globalThis as Record<string, unknown>;
  const set = new Set<symbol>();
  const factories: Array<() => unknown> = [
    () =>
      typeof g.EventTarget === 'function' &&
      new (g.EventTarget as new () => object)(),
    () =>
      typeof g.AbortController === 'function' &&
      new (g.AbortController as new () => object)(),
    () =>
      typeof g.AbortController === 'function' &&
      new (g.AbortController as new () => { signal: object })().signal,
    () =>
      typeof g.Headers === 'function' && new (g.Headers as new () => object)(),
    () =>
      typeof g.FormData === 'function' &&
      new (g.FormData as new () => object)(),
    () =>
      typeof g.Response === 'function' &&
      new (g.Response as new () => object)(),
    () =>
      typeof g.Request === 'function' &&
      new (g.Request as new (url: string) => object)('https://example.com'),
    () =>
      typeof g.Event === 'function' &&
      new (g.Event as new (t: string) => object)('x'),
    () =>
      typeof g.Blob === 'function' &&
      new (g.Blob as new (p: unknown[]) => object)([]),
    () =>
      typeof g.ReadableStream === 'function' &&
      new (g.ReadableStream as new () => object)(),
    () =>
      typeof g.WritableStream === 'function' &&
      new (g.WritableStream as new () => object)(),
    () =>
      typeof g.TransformStream === 'function' &&
      new (g.TransformStream as new () => object)(),
    () =>
      typeof g.TextEncoder === 'function' &&
      new (g.TextEncoder as new () => object)(),
    () =>
      typeof g.TextDecoder === 'function' &&
      new (g.TextDecoder as new () => object)(),
    () =>
      typeof g.URL === 'function' &&
      new (g.URL as new (u: string) => object)('https://example.com'),
    () =>
      typeof g.URLSearchParams === 'function' &&
      new (g.URLSearchParams as new () => object)(),
    () => {
      if (typeof g.MessageChannel !== 'function') return undefined;
      const mc = new (
        g.MessageChannel as new () => {
          port1: { close?: () => void };
          port2: { close?: () => void };
        }
      )();
      mc.port2?.close?.();
      return mc.port1;
    },
  ];
  for (const make of factories) {
    try {
      const inst = make();
      if (inst && typeof inst === 'object') {
        for (const sym of OBJ_GET_OWN_SYMS(inst)) {
          set.add(sym);
        }
        const closable = inst as { close?: () => void };
        if (typeof closable.close === 'function') closable.close();
      }
    } catch {
      // Ignore unavailable host constructors.
    }
  }
  return [...set];
})();

function getGlobalProtoGetter(
  name: string,
  prop: string
): Function | undefined {
  try {
    const ctor = (globalThis as Record<string, unknown>)[name] as
      { prototype?: object } | undefined;
    const fn = ctor?.prototype
      ? OBJ_GET_OWN_DESC(ctor.prototype, prop)?.get
      : undefined;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
}

function getGlobalProtoMethod(
  name: string,
  prop: string
): Function | undefined {
  try {
    const ctor = (globalThis as Record<string, unknown>)[name] as
      { prototype?: Record<string, unknown> } | undefined;
    const fn = ctor?.prototype?.[prop];
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
}

function getIntlProtoMethod(name: string, prop: string): Function | undefined {
  try {
    const intlObj = (
      globalThis as unknown as {
        Intl?: Record<string, { prototype?: Record<string, unknown> }>;
      }
    ).Intl;
    const fn = intlObj?.[name]?.prototype?.[prop];
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
}

function getIntlProtoGetter(name: string, prop: string): Function | undefined {
  try {
    const intlObj = (
      globalThis as unknown as { Intl?: Record<string, { prototype?: object }> }
    ).Intl;
    const proto = intlObj?.[name]?.prototype;
    const fn = proto ? OBJ_GET_OWN_DESC(proto, prop)?.get : undefined;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
}

const ALWAYS_BRAND_PROBES: ReadonlyArray<readonly [Function, unknown[]]> =
  (() => {
    const raw: Array<readonly [Function | undefined, unknown[]]> = [
      [getGlobalProtoMethod('WeakRef', 'deref'), []],
      [
        getGlobalProtoMethod('FinalizationRegistry', 'unregister'),
        [PROBE_TOKEN],
      ],
      [getGlobalProtoGetter('URL', 'href'), []],
      [getGlobalProtoMethod('URLSearchParams', 'has'), ['']],
      [getGlobalProtoGetter('Event', 'type'), []],
      [
        getGlobalProtoMethod('EventTarget', 'removeEventListener'),
        ['__knolo_probe__', NOOP],
      ],
      [getGlobalProtoGetter('AbortController', 'signal'), []],
      [getGlobalProtoGetter('AbortSignal', 'aborted'), []],
      [getGlobalProtoGetter('Blob', 'size'), []],
      [getGlobalProtoGetter('TextEncoder', 'encoding'), []],
      [getGlobalProtoGetter('TextDecoder', 'encoding'), []],
      [getGlobalProtoGetter('ReadableStream', 'locked'), []],
      [getGlobalProtoGetter('WritableStream', 'locked'), []],
      [getGlobalProtoGetter('TransformStream', 'readable'), []],
      [getGlobalProtoMethod('Headers', 'has'), ['x']],
      [getGlobalProtoMethod('FormData', 'has'), ['x']],
      [getGlobalProtoGetter('Response', 'status'), []],
      [getGlobalProtoGetter('Request', 'url'), []],
      [getGlobalProtoGetter('DOMException', 'name'), []],
      [getIntlProtoMethod('DateTimeFormat', 'resolvedOptions'), []],
      [getIntlProtoMethod('NumberFormat', 'resolvedOptions'), []],
      [getIntlProtoMethod('Collator', 'resolvedOptions'), []],
      [getIntlProtoMethod('PluralRules', 'resolvedOptions'), []],
      [getIntlProtoMethod('RelativeTimeFormat', 'resolvedOptions'), []],
      [getIntlProtoMethod('ListFormat', 'resolvedOptions'), []],
      [getIntlProtoMethod('Segmenter', 'resolvedOptions'), []],
      [getIntlProtoMethod('DisplayNames', 'resolvedOptions'), []],
      [getIntlProtoGetter('Locale', 'baseName'), []],
      [
        (() => {
          try {
            return (OBJ_GET_PROTO([][Symbol.iterator]()) as { next?: Function })
              .next;
          } catch {
            return undefined;
          }
        })(),
        [],
      ],
      [
        (() => {
          try {
            return (OBJ_GET_PROTO(''[Symbol.iterator]()) as { next?: Function })
              .next;
          } catch {
            return undefined;
          }
        })(),
        [],
      ],
      [
        (() => {
          try {
            return (OBJ_GET_PROTO('a'.matchAll(/a/g)) as { next?: Function })
              .next;
          } catch {
            return undefined;
          }
        })(),
        [],
      ],
    ];
    try {
      const hdrs = (
        globalThis as unknown as { Headers?: { prototype?: object } }
      ).Headers;
      if (hdrs?.prototype) {
        for (const sym of OBJ_GET_OWN_SYMS(hdrs.prototype)) {
          const getter = OBJ_GET_OWN_DESC(hdrs.prototype, sym)?.get;
          if (typeof getter === 'function') {
            let throwsOnPlain = false;
            try {
              REFLECT_APPLY(getter, {}, []);
            } catch {
              throwsOnPlain = true;
            }
            if (throwsOnPlain) raw.push([getter, []]);
          }
        }
      }
    } catch {
      // Ignore unavailable Headers prototype symbols.
    }
    return raw.filter(
      (entry): entry is readonly [Function, unknown[]] =>
        typeof entry[0] === 'function'
    );
  })();

const FALLBACK_JS_PROBES: ReadonlyArray<readonly [Function, unknown[]]> = (
  [
    [Date.prototype.valueOf, []],
    [OBJ_GET_OWN_DESC(RegExp.prototype, 'source')?.get, []],
    [OBJ_GET_OWN_DESC(Map.prototype, 'size')?.get, []],
    [OBJ_GET_OWN_DESC(Set.prototype, 'size')?.get, []],
    [WeakMap.prototype.has, [PROBE_TOKEN]],
    [WeakSet.prototype.has, [PROBE_TOKEN]],
    [Promise.prototype.then, [NOOP, NOOP]],
    [OBJ_GET_OWN_DESC(ArrayBuffer.prototype, 'byteLength')?.get, []],
    [getGlobalProtoGetter('SharedArrayBuffer', 'byteLength'), []],
    [OBJ_GET_OWN_DESC(DataView.prototype, 'byteLength')?.get, []],
    [Boolean.prototype.valueOf, []],
    [Number.prototype.valueOf, []],
    [String.prototype.valueOf, []],
    [Symbol.prototype.valueOf, []],
    [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
    [
      (() => {
        try {
          return (OBJ_GET_PROTO(new Map().entries()) as { next?: Function })
            .next;
        } catch {
          return undefined;
        }
      })(),
      [],
    ],
    [
      (() => {
        try {
          return (OBJ_GET_PROTO(new Set().values()) as { next?: Function })
            .next;
        } catch {
          return undefined;
        }
      })(),
      [],
    ],
    [
      (() => {
        try {
          return (OBJ_GET_PROTO((function* () {})()) as { return?: Function })
            .return;
        } catch {
          return undefined;
        }
      })(),
      [],
    ],
  ] as Array<readonly [Function | undefined, unknown[]]>
).filter(
  (entry): entry is readonly [Function, unknown[]] =>
    typeof entry[0] === 'function'
);

const TYPED_ARRAY_TAG_GETTER: (() => unknown) | undefined = (() => {
  try {
    return OBJ_GET_OWN_DESC(
      OBJ_GET_PROTO(Uint8Array.prototype),
      Symbol.toStringTag
    )?.get;
  } catch {
    return undefined;
  }
})();

const CLEARED_PLAIN_OBJECTS = new WeakSet<object>();

function withSuppressedStackTrace<T>(fn: () => T): T {
  const desc = OBJ_GET_OWN_DESC(Error, 'stackTraceLimit');
  const canSuppress = Boolean(desc && desc.writable);
  const errorCtor = Error as { stackTraceLimit?: number };
  const prev = canSuppress ? errorCtor.stackTraceLimit : undefined;
  if (canSuppress) errorCtor.stackTraceLimit = 0;
  try {
    return fn();
  } finally {
    if (canSuppress) errorCtor.stackTraceLimit = prev;
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (NODE_UTIL_TYPES !== undefined) {
    if (
      NODE_UTIL_TYPES.isNativeError(value) ||
      NODE_UTIL_TYPES.isDate(value) ||
      NODE_UTIL_TYPES.isMap(value) ||
      NODE_UTIL_TYPES.isSet(value) ||
      NODE_UTIL_TYPES.isRegExp(value) ||
      NODE_UTIL_TYPES.isPromise(value) ||
      NODE_UTIL_TYPES.isWeakMap(value) ||
      NODE_UTIL_TYPES.isWeakSet(value) ||
      NODE_UTIL_TYPES.isBoxedPrimitive(value) ||
      NODE_UTIL_TYPES.isArrayBuffer(value) ||
      NODE_UTIL_TYPES.isSharedArrayBuffer(value) ||
      NODE_UTIL_TYPES.isDataView(value) ||
      NODE_UTIL_TYPES.isTypedArray(value) ||
      NODE_UTIL_TYPES.isArgumentsObject(value) ||
      NODE_UTIL_TYPES.isGeneratorObject(value) ||
      NODE_UTIL_TYPES.isMapIterator(value) ||
      NODE_UTIL_TYPES.isSetIterator(value) ||
      NODE_UTIL_TYPES.isModuleNamespaceObject(value) ||
      NODE_UTIL_TYPES.isExternal(value) ||
      (typeof NODE_UTIL_TYPES.isKeyObject === 'function' &&
        NODE_UTIL_TYPES.isKeyObject(value)) ||
      (typeof NODE_UTIL_TYPES.isCryptoKey === 'function' &&
        NODE_UTIL_TYPES.isCryptoKey(value))
    ) {
      return true;
    }
  } else {
    try {
      if (value instanceof Error) return true;
    } catch {
      return true;
    }
    if (TYPED_ARRAY_TAG_GETTER !== undefined) {
      try {
        if (REFLECT_APPLY(TYPED_ARRAY_TAG_GETTER, value, []) !== undefined)
          return true;
      } catch {
        // not a TypedArray
      }
    }
  }
  for (let i = 0; i < HOST_BRAND_SYMBOLS.length; i += 1) {
    if (REFLECT_APPLY(HAS_OWN, value, [HOST_BRAND_SYMBOLS[i]])) return true;
  }
  return withSuppressedStackTrace(() => {
    if (NODE_UTIL_TYPES === undefined) {
      for (let i = 0; i < FALLBACK_JS_PROBES.length; i += 1) {
        const [fn, args] = FALLBACK_JS_PROBES[i];
        try {
          REFLECT_APPLY(fn, value, args);
          return true;
        } catch {
          // not this built-in slot
        }
      }
    }
    for (let i = 0; i < ALWAYS_BRAND_PROBES.length; i += 1) {
      const [fn, args] = ALWAYS_BRAND_PROBES[i];
      try {
        REFLECT_APPLY(fn, value, args);
        return true;
      } catch {
        // not this built-in slot
      }
    }
    return false;
  });
}

function isPlainObjectCore(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    const canCache =
      NODE_UTIL_TYPES !== undefined &&
      NODE_UTIL_TYPES.isProxy?.(value) === false;
    if (canCache && CLEARED_PLAIN_OBJECTS.has(value)) return true;
    if (hasBuiltinBrand(value)) return false;
    if (canCache) CLEARED_PLAIN_OBJECTS.add(value);
    return true;
  } catch {
    return false;
  }
}

function readOwnSinglePass(
  value: object,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    const desc = OBJ_GET_OWN_DESC(value, key);
    if (!desc) {
      return { ok: true, present: false, value: undefined };
    }
    if (REFLECT_APPLY(HAS_OWN, desc, ['get'])) {
      const getter = desc.get;
      return {
        ok: true,
        present: true,
        value:
          typeof getter === 'function'
            ? REFLECT_APPLY(getter, value, [])
            : undefined,
      };
    }
    return { ok: true, present: true, value: desc.value };
  } catch {
    return { ok: false };
  }
}

export function isToolCallV1(x: unknown): x is ToolCallV1 {
  if (!isPlainObjectCore(x)) return false;
  const typeField = readOwnSinglePass(x, 'type');
  const callIdField = readOwnSinglePass(x, 'callId');
  const toolField = readOwnSinglePass(x, 'tool');
  const argsField = readOwnSinglePass(x, 'args');
  if (
    !typeField.ok ||
    !callIdField.ok ||
    !toolField.ok ||
    !argsField.ok ||
    !typeField.present ||
    !callIdField.present ||
    !toolField.present ||
    !argsField.present
  ) {
    return false;
  }
  return (
    typeField.value === 'tool_call' &&
    typeof callIdField.value === 'string' &&
    callIdField.value.trim().length > 0 &&
    typeof toolField.value === 'string' &&
    toolField.value.trim().length > 0 &&
    isPlainObjectCore(argsField.value)
  );
}

export function isToolResultV1(x: unknown): x is ToolResultV1 {
  if (!isPlainObjectCore(x)) return false;
  const typeField = readOwnSinglePass(x, 'type');
  const callIdField = readOwnSinglePass(x, 'callId');
  const toolField = readOwnSinglePass(x, 'tool');
  const okField = readOwnSinglePass(x, 'ok');
  if (
    !typeField.ok ||
    !callIdField.ok ||
    !toolField.ok ||
    !okField.ok ||
    !typeField.present ||
    !callIdField.present ||
    !toolField.present ||
    !okField.present ||
    typeField.value !== 'tool_result' ||
    typeof callIdField.value !== 'string' ||
    callIdField.value.trim().length === 0 ||
    typeof toolField.value !== 'string' ||
    toolField.value.trim().length === 0 ||
    typeof okField.value !== 'boolean'
  ) {
    return false;
  }

  const errorField = readOwnSinglePass(x, 'error');
  if (!errorField.ok) return false;
  if (okField.value) {
    return !errorField.present || errorField.value === undefined;
  }

  if (!errorField.present || !isPlainObjectCore(errorField.value)) return false;
  const messageField = readOwnSinglePass(errorField.value, 'message');
  if (
    !messageField.ok ||
    !messageField.present ||
    typeof messageField.value !== 'string' ||
    messageField.value.trim().length === 0
  ) {
    return false;
  }
  const codeField = readOwnSinglePass(errorField.value, 'code');
  if (!codeField.ok) return false;
  if (codeField.present && codeField.value !== undefined) {
    if (
      typeof codeField.value !== 'string' ||
      codeField.value.trim().length === 0
    ) {
      return false;
    }
  }
  return true;
}
