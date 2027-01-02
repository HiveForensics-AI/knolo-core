import type { Pack } from '../pack.runtime.js';
import {
  canonicalEvidence,
  computeEdgeId,
  computeNodeId,
  finalizeGraph,
  normalizeClaimLabel,
} from './claim_graph.js';
import type { ClaimEdge, ClaimGraph, ClaimNode } from './claim_graph.js';

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const NOOP_BRAND = (): void => {};
const SENTINEL_TARGET: object = {};

type NodeUtilTypes = {
  isNativeError?: (v: unknown) => boolean;
  isDate?: (v: unknown) => boolean;
  isRegExp?: (v: unknown) => boolean;
  isMap?: (v: unknown) => boolean;
  isSet?: (v: unknown) => boolean;
  isWeakMap?: (v: unknown) => boolean;
  isWeakSet?: (v: unknown) => boolean;
  isPromise?: (v: unknown) => boolean;
  isAnyArrayBuffer?: (v: unknown) => boolean;
  isArrayBufferView?: (v: unknown) => boolean;
  isBoxedPrimitive?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isGeneratorObject?: (v: unknown) => boolean;
  isAsyncFunction?: (v: unknown) => boolean;
  isMapIterator?: (v: unknown) => boolean;
  isSetIterator?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
  isExternal?: (v: unknown) => boolean;
  isCryptoKey?: (v: unknown) => boolean;
  isKeyObject?: (v: unknown) => boolean;
  isProxy?: (v: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => { types?: NodeUtilTypes };
        };
      }
    ).process;
    return typeof proc?.getBuiltinModule === 'function'
      ? proc.getBuiltinModule('node:util')?.types
      : undefined;
  } catch {
    return undefined;
  }
})();

function getGlobalCtor(name: string): { prototype?: object } | undefined {
  const val = (globalThis as Record<string, unknown>)[name];
  return typeof val === 'function'
    ? (val as { prototype?: object })
    : undefined;
}

function getProtoGetter(
  ctor: { prototype?: object } | undefined,
  prop: string
): ((this: unknown) => unknown) | undefined {
  if (!ctor?.prototype) return undefined;
  const fn = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ctor.prototype, prop)?.get;
  return typeof fn === 'function'
    ? (fn as (this: unknown) => unknown)
    : undefined;
}

function getProtoMethod(
  ctor: { prototype?: object } | undefined,
  prop: string
): ((this: unknown, ...args: unknown[]) => unknown) | undefined {
  if (!ctor?.prototype) return undefined;
  const fn = (ctor.prototype as Record<string, unknown>)[prop];
  return typeof fn === 'function'
    ? (fn as (this: unknown, ...args: unknown[]) => unknown)
    : undefined;
}

function collectProtoSymbolGetters(
  ctor: { prototype?: object } | undefined
): Array<(this: unknown) => unknown> {
  if (!ctor?.prototype) return [];
  const out: Array<(this: unknown) => unknown> = [];
  for (const sym of OBJ_GET_OWN_PROPERTY_SYMBOLS(ctor.prototype)) {
    const g = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ctor.prototype, sym)?.get;
    if (typeof g === 'function') out.push(g as (this: unknown) => unknown);
  }
  return out;
}

const HOST_BRAND_SYMBOLS: symbol[] = (() => {
  const syms = new Set<symbol>();
  const makers: Array<() => object> = [
    () =>
      new (
        globalThis as unknown as { EventTarget: new () => object }
      ).EventTarget(),
    () =>
      new (globalThis as unknown as { FormData: new () => object }).FormData(),
    () =>
      new (
        globalThis as unknown as { Request: new (u: string) => object }
      ).Request('https://example.invalid'),
    () =>
      new (
        globalThis as unknown as { Response: new (b: string) => object }
      ).Response(''),
    () => {
      const MC = (
        globalThis as unknown as {
          MessageChannel: new () => {
            port1: object & { close: () => void };
            port2: { close: () => void };
          };
        }
      ).MessageChannel;
      const mc = new MC();
      try {
        return mc.port1;
      } finally {
        mc.port1.close();
        mc.port2.close();
      }
    },
  ];
  for (const make of makers) {
    try {
      for (const s of OBJ_GET_OWN_PROPERTY_SYMBOLS(make())) syms.add(s);
    } catch {
      /* unavailable */
    }
  }
  return [...syms];
})();

function getIntlMethod(
  name: string,
  method: string
): ((this: unknown) => unknown) | undefined {
  const intlObj = (globalThis as { Intl?: Record<string, unknown> }).Intl;
  const ctor = intlObj?.[name] as { prototype?: object } | undefined;
  return getProtoMethod(ctor, method);
}

function getIntlGetter(
  name: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const intlObj = (globalThis as { Intl?: Record<string, unknown> }).Intl;
  const ctor = intlObj?.[name] as { prototype?: object } | undefined;
  return getProtoGetter(ctor, prop);
}

const ALWAYS_BRAND_PROBES: Array<
  [(this: unknown, ...args: unknown[]) => unknown, unknown[]]
> = (() => {
  const entries: Array<
    [((this: unknown, ...args: unknown[]) => unknown) | undefined, unknown[]]
  > = [
    [getProtoMethod(getGlobalCtor('WeakRef'), 'deref'), []],
    [
      getProtoMethod(getGlobalCtor('FinalizationRegistry'), 'unregister'),
      [SENTINEL_TARGET],
    ],
    [getProtoGetter(getGlobalCtor('URL'), 'href'), []],
    [getProtoMethod(getGlobalCtor('URLSearchParams'), 'has'), ['x']],
    [getProtoGetter(getGlobalCtor('AbortSignal'), 'aborted'), []],
    [getProtoGetter(getGlobalCtor('AbortController'), 'signal'), []],
    [getProtoGetter(getGlobalCtor('Blob'), 'size'), []],
    [getProtoMethod(getGlobalCtor('Headers'), 'has'), ['x']],
    [getProtoMethod(getGlobalCtor('FormData'), 'has'), ['x']],
    [getProtoGetter(getGlobalCtor('Request'), 'url'), []],
    [getProtoGetter(getGlobalCtor('Response'), 'status'), []],
    [getProtoGetter(getGlobalCtor('TextEncoder'), 'encoding'), []],
    [getProtoGetter(getGlobalCtor('TextDecoder'), 'encoding'), []],
    [getProtoGetter(getGlobalCtor('DOMException'), 'name'), []],
    [getProtoGetter(getGlobalCtor('ReadableStream'), 'locked'), []],
    [getProtoGetter(getGlobalCtor('WritableStream'), 'locked'), []],
    [getProtoGetter(getGlobalCtor('TransformStream'), 'readable'), []],
    [getProtoGetter(getGlobalCtor('Event'), 'type'), []],
    [getProtoGetter(getGlobalCtor('MessageChannel'), 'port1'), []],
    [getProtoGetter(getGlobalCtor('BroadcastChannel'), 'name'), []],
    [getIntlMethod('Collator', 'resolvedOptions'), []],
    [getIntlMethod('DateTimeFormat', 'resolvedOptions'), []],
    [getIntlMethod('DisplayNames', 'resolvedOptions'), []],
    [getIntlMethod('DurationFormat', 'resolvedOptions'), []],
    [getIntlMethod('ListFormat', 'resolvedOptions'), []],
    [getIntlGetter('Locale', 'baseName'), []],
    [getIntlMethod('NumberFormat', 'resolvedOptions'), []],
    [getIntlMethod('PluralRules', 'resolvedOptions'), []],
    [getIntlMethod('RelativeTimeFormat', 'resolvedOptions'), []],
    [getIntlMethod('Segmenter', 'resolvedOptions'), []],
    [
      (
        OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
  ];
  for (const getter of collectProtoSymbolGetters(getGlobalCtor('Headers'))) {
    entries.push([getter, []]);
  }
  return entries.filter(
    (
      item
    ): item is [(this: unknown, ...args: unknown[]) => unknown, unknown[]] =>
      typeof item[0] === 'function'
  );
})();

const FALLBACK_CORE_PROBES: Array<
  [(this: unknown, ...args: unknown[]) => unknown, unknown[]]
> = (() => {
  const entries: Array<
    [((this: unknown, ...args: unknown[]) => unknown) | undefined, unknown[]]
  > = [
    [getProtoMethod(Date, 'valueOf'), []],
    [getProtoGetter(RegExp, 'source'), []],
    [getProtoGetter(Map, 'size'), []],
    [getProtoGetter(Set, 'size'), []],
    [getProtoMethod(WeakMap, 'has'), [SENTINEL_TARGET]],
    [getProtoMethod(WeakSet, 'has'), [SENTINEL_TARGET]],
    [getProtoMethod(Promise, 'then'), [NOOP_BRAND, NOOP_BRAND]],
    [getProtoGetter(ArrayBuffer, 'byteLength'), []],
    [getProtoGetter(getGlobalCtor('SharedArrayBuffer'), 'byteLength'), []],
    [getProtoGetter(DataView, 'byteLength'), []],
    [getProtoMethod(Boolean, 'valueOf'), []],
    [getProtoMethod(Number, 'valueOf'), []],
    [getProtoMethod(String, 'valueOf'), []],
    [getProtoMethod(Symbol, 'valueOf'), []],
    [getProtoMethod(getGlobalCtor('BigInt'), 'valueOf'), []],
    [
      (
        OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF((function* () {})()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
  ];
  return entries.filter(
    (
      item
    ): item is [(this: unknown, ...args: unknown[]) => unknown, unknown[]] =>
      typeof item[0] === 'function'
  );
})();

const TYPED_ARRAY_TAG_BRAND = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

const SLOT_CLEARED_OBJECTS = new WeakSet<object>();

function withSuppressedStackTrace<T>(fn: () => T): T {
  const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(Error, 'stackTraceLimit');
  if (!desc || desc.writable !== true || typeof desc.value !== 'number') {
    return fn();
  }
  const prev = desc.value;
  try {
    (Error as { stackTraceLimit: number }).stackTraceLimit = 0;
    return fn();
  } finally {
    try {
      (Error as { stackTraceLimit: number }).stackTraceLimit = prev;
    } catch {
      /* ignore */
    }
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  const canCache =
    NODE_UTIL_TYPES !== undefined && NODE_UTIL_TYPES.isProxy?.(value) === false;
  if (canCache && SLOT_CLEARED_OBJECTS.has(value)) return false;

  try {
    for (let i = 0; i < HOST_BRAND_SYMBOLS.length; i += 1) {
      if (REFLECT_APPLY(OBJ_HAS_OWN, value, [HOST_BRAND_SYMBOLS[i]])) {
        return true;
      }
    }
  } catch {
    return true;
  }

  if (NODE_UTIL_TYPES !== undefined) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isDate?.(value) ||
        NODE_UTIL_TYPES.isRegExp?.(value) ||
        NODE_UTIL_TYPES.isMap?.(value) ||
        NODE_UTIL_TYPES.isSet?.(value) ||
        NODE_UTIL_TYPES.isWeakMap?.(value) ||
        NODE_UTIL_TYPES.isWeakSet?.(value) ||
        NODE_UTIL_TYPES.isPromise?.(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        NODE_UTIL_TYPES.isArrayBufferView?.(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isAsyncFunction?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        (OBJ_GET_OWN_PROPERTY_SYMBOLS(value).length > 0 &&
          (NODE_UTIL_TYPES.isCryptoKey?.(value) ||
            NODE_UTIL_TYPES.isKeyObject?.(value)))
      ) {
        return true;
      }
    } catch {
      return true;
    }
  } else {
    try {
      if (value instanceof Error || ArrayBuffer.isView(value)) return true;
    } catch {
      return true;
    }
    if (TYPED_ARRAY_TAG_BRAND) {
      try {
        if (REFLECT_APPLY(TYPED_ARRAY_TAG_BRAND, value, []) !== undefined) {
          return true;
        }
      } catch {
        /* not TypedArray */
      }
    }
  }

  const matched = withSuppressedStackTrace(() => {
    if (NODE_UTIL_TYPES === undefined) {
      for (let i = 0; i < FALLBACK_CORE_PROBES.length; i += 1) {
        const [fn, args] = FALLBACK_CORE_PROBES[i];
        try {
          REFLECT_APPLY(fn, value, args);
          return true;
        } catch {
          /* not this built-in */
        }
      }
    }
    for (let i = 0; i < ALWAYS_BRAND_PROBES.length; i += 1) {
      const [fn, args] = ALWAYS_BRAND_PROBES[i];
      try {
        REFLECT_APPLY(fn, value, args);
        return true;
      } catch {
        /* not this built-in */
      }
    }
    return false;
  });
  if (matched) return true;
  if (canCache) SLOT_CLEARED_OBJECTS.add(value);
  return false;
}

function isPlainObjectCore(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTOTYPE_OF(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasBuiltinBrand(value);
}

const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const TYPED_ARRAY_COPY_WITHIN = (
  TYPED_ARRAY_PROTO as {
    copyWithin?: (target: number, start: number, end?: number) => unknown;
  }
).copyWithin;
const OBJ_KEYS = Object.keys;
const MAX_LOG_OPS = 1_000_000;
const MAX_JSON_DEPTH = 32;

function snapshotUint8Array(data: unknown): Uint8Array {
  if (
    !data ||
    typeof data !== 'object' ||
    !ArrayBuffer.isView(data) ||
    !TYPED_ARRAY_TAG_GETTER
  ) {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  try {
    if (REFLECT_APPLY(TYPED_ARRAY_TAG_GETTER, data, []) !== 'Uint8Array') {
      throw new Error('Invalid ClaimGraphLog payload');
    }
    if (typeof TYPED_ARRAY_COPY_WITHIN === 'function') {
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, data, [0, 0, 0]);
    }
    const backing = TYPED_ARRAY_BUFFER_GETTER
      ? (REFLECT_APPLY(TYPED_ARRAY_BUFFER_GETTER, data, []) as ArrayBufferLike)
      : (data as Uint8Array).buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET_GETTER, data, []))
      : (data as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH_GETTER, data, []))
      : (data as Uint8Array).byteLength;
    const slice = new Uint8Array(backing, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(slice);
    return copy;
  } catch {
    throw new Error('Invalid ClaimGraphLog payload');
  }
}

function assertNoOwnProto(
  value: unknown,
  seen: Set<object> = new Set(),
  depth = 0
): void {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  if (value === null || typeof value !== 'object') return;
  if (seen.has(value)) throw new Error('Invalid ClaimGraphLog payload');
  seen.add(value);
  try {
    if (ARRAY_IS_ARRAY(value)) {
      for (let i = 0; i < value.length; i += 1) {
        if (!REFLECT_APPLY(OBJ_HAS_OWN, value, [i])) {
          throw new Error('Invalid ClaimGraphLog payload');
        }
        assertNoOwnProto(value[i], seen, depth + 1);
      }
      return;
    }
    if (!isPlainObjectCore(value)) {
      throw new Error('Invalid ClaimGraphLog payload');
    }
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, ['__proto__'])) {
      throw new Error('Invalid ClaimGraphLog payload');
    }
    const keys = OBJ_KEYS(value);
    for (let i = 0; i < keys.length; i += 1) {
      assertNoOwnProto(value[keys[i]], seen, depth + 1);
    }
  } finally {
    seen.delete(value);
  }
}

function readOwnField(record: object, key: string): unknown {
  try {
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
    if (!desc) return undefined;
    return 'get' in desc
      ? typeof desc.get === 'function'
        ? REFLECT_APPLY(desc.get, record, [])
        : undefined
      : desc.value;
  } catch {
    throw new TypeError('Invalid ClaimGraphLog field');
  }
}

function makeLogError(errorKind: 'type' | 'payload', typeMsg: string): Error {
  return errorKind === 'payload'
    ? new Error('Invalid ClaimGraphLog payload')
    : new TypeError(typeMsg);
}

function readOwnElement(
  arr: unknown[],
  index: number,
  errorKind: 'type' | 'payload',
  typeMsg: string
): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(arr, String(index));
  } catch {
    throw makeLogError(errorKind, typeMsg);
  }
  if (!desc) throw makeLogError(errorKind, typeMsg);
  try {
    return 'get' in desc
      ? typeof desc.get === 'function'
        ? REFLECT_APPLY(desc.get, arr, [])
        : undefined
      : desc.value;
  } catch {
    throw makeLogError(errorKind, typeMsg);
  }
}

function snapshotOp(raw: unknown, errorKind: 'type' | 'payload'): ClaimOp {
  if (!isPlainObjectCore(raw)) {
    throw makeLogError(errorKind, 'Invalid ClaimOp');
  }
  let op: unknown;
  let ts: unknown;
  let actor: unknown;
  try {
    op = readOwnField(raw, 'op');
    ts = readOwnField(raw, 'ts');
    actor = readOwnField(raw, 'actor');
  } catch {
    throw makeLogError(errorKind, 'Invalid ClaimOp');
  }
  if (
    typeof ts !== 'number' ||
    !Number.isFinite(ts) ||
    Object.is(ts, -0) ||
    typeof actor !== 'string'
  ) {
    throw makeLogError(errorKind, 'Invalid ClaimOp');
  }
  if (op === 'upsert_node') {
    let id: unknown;
    let label: unknown;
    let rawProps: unknown;
    try {
      id = readOwnField(raw, 'id');
      label = readOwnField(raw, 'label');
      rawProps = readOwnField(raw, 'props');
    } catch {
      throw makeLogError(errorKind, 'Invalid ClaimOp');
    }
    if (
      (id !== undefined && typeof id !== 'string') ||
      typeof label !== 'string'
    ) {
      throw makeLogError(errorKind, 'Invalid ClaimOp');
    }
    let props: Record<string, string> | undefined;
    if (rawProps !== undefined) {
      if (!isPlainObjectCore(rawProps)) {
        throw makeLogError(errorKind, 'Invalid ClaimOp');
      }
      let keys: string[];
      try {
        if (REFLECT_APPLY(OBJ_HAS_OWN, rawProps, ['__proto__'])) {
          throw makeLogError(errorKind, 'Invalid ClaimOp');
        }
        keys = OBJ_KEYS(rawProps);
      } catch {
        throw makeLogError(errorKind, 'Invalid ClaimOp');
      }
      props = {};
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        let v: unknown;
        try {
          v = readOwnField(rawProps, k);
        } catch {
          throw makeLogError(errorKind, 'Invalid ClaimOp');
        }
        if (typeof v !== 'string') {
          throw makeLogError(errorKind, 'Invalid ClaimOp');
        }
        props[k] = v;
      }
    }
    return {
      op: 'upsert_node',
      ...(id === undefined ? {} : { id }),
      label,
      ...(props === undefined ? {} : { props }),
      ts,
      actor,
    };
  }
  if (op === 'add_edge') {
    let from: unknown;
    let p: unknown;
    let to: unknown;
    let rawEvidence: unknown;
    try {
      from = readOwnField(raw, 'from');
      p = readOwnField(raw, 'p');
      to = readOwnField(raw, 'to');
      rawEvidence = readOwnField(raw, 'evidence');
    } catch {
      throw makeLogError(errorKind, 'Invalid ClaimOp');
    }
    if (
      typeof from !== 'string' ||
      typeof p !== 'string' ||
      typeof to !== 'string'
    ) {
      throw makeLogError(errorKind, 'Invalid ClaimOp');
    }
    let evidence: number[] | undefined;
    if (rawEvidence !== undefined) {
      let isArr = false;
      let len: unknown;
      try {
        isArr = ARRAY_IS_ARRAY(rawEvidence);
        if (isArr) len = (rawEvidence as unknown[]).length;
      } catch {
        throw makeLogError(errorKind, 'Invalid ClaimOp');
      }
      if (
        !isArr ||
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0) ||
        len > MAX_LOG_OPS
      ) {
        throw makeLogError(errorKind, 'Invalid ClaimOp');
      }
      evidence = [];
      for (let i = 0; i < len; i += 1) {
        const entry = readOwnElement(
          rawEvidence as unknown[],
          i,
          errorKind,
          'Invalid ClaimOp'
        );
        if (
          typeof entry !== 'number' ||
          !Number.isFinite(entry) ||
          Object.is(entry, -0)
        ) {
          throw makeLogError(errorKind, 'Invalid ClaimOp');
        }
        evidence.push(entry);
      }
      let endLen: unknown;
      try {
        endLen = (rawEvidence as unknown[]).length;
      } catch {
        throw makeLogError(errorKind, 'Invalid ClaimOp');
      }
      if (!Object.is(endLen, len)) {
        throw makeLogError(errorKind, 'Invalid ClaimOp');
      }
    }
    return {
      op: 'add_edge',
      from,
      p,
      to,
      ...(evidence === undefined ? {} : { evidence }),
      ts,
      actor,
    };
  }
  if (op === 'tombstone_edge') {
    let edgeId: unknown;
    try {
      edgeId = readOwnField(raw, 'edgeId');
    } catch {
      throw makeLogError(errorKind, 'Invalid ClaimOp');
    }
    if (typeof edgeId !== 'string') {
      throw makeLogError(errorKind, 'Invalid ClaimOp');
    }
    return {
      op: 'tombstone_edge',
      edgeId,
      ts,
      actor,
    };
  }
  throw makeLogError(errorKind, 'Invalid ClaimOp');
}

function snapshotLog(
  raw: unknown,
  errorKind: 'type' | 'payload'
): ClaimGraphLog {
  if (!isPlainObjectCore(raw)) {
    throw makeLogError(errorKind, 'Invalid ClaimGraphLog');
  }
  let version: unknown;
  let rawOps: unknown;
  try {
    version = readOwnField(raw, 'version');
    rawOps = readOwnField(raw, 'ops');
  } catch {
    throw makeLogError(errorKind, 'Invalid ClaimGraphLog');
  }
  if (version !== 1) {
    throw makeLogError(errorKind, 'Invalid ClaimGraphLog');
  }
  let isArr = false;
  let len: unknown;
  try {
    isArr = ARRAY_IS_ARRAY(rawOps);
    if (isArr) len = (rawOps as unknown[]).length;
  } catch {
    throw makeLogError(errorKind, 'Invalid ClaimGraphLog');
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > MAX_LOG_OPS
  ) {
    throw makeLogError(errorKind, 'Invalid ClaimGraphLog');
  }
  const ops: ClaimOp[] = [];
  for (let i = 0; i < len; i += 1) {
    const entry = readOwnElement(
      rawOps as unknown[],
      i,
      errorKind,
      'Invalid ClaimGraphLog'
    );
    ops.push(snapshotOp(entry, errorKind));
  }
  let endLen: unknown;
  try {
    endLen = (rawOps as unknown[]).length;
  } catch {
    throw makeLogError(errorKind, 'Invalid ClaimGraphLog');
  }
  if (!Object.is(endLen, len)) {
    throw makeLogError(errorKind, 'Invalid ClaimGraphLog');
  }
  return { version: 1, ops };
}

export type ClaimOp =
  | {
      op: 'upsert_node';
      id?: string;
      label: string;
      props?: Record<string, string>;
      ts: number;
      actor: string;
    }
  | {
      op: 'add_edge';
      from: string;
      p: string;
      to: string;
      evidence?: number[];
      ts: number;
      actor: string;
    }
  | {
      op: 'tombstone_edge';
      edgeId: string;
      ts: number;
      actor: string;
    };

export type ClaimGraphLog = { version: 1; ops: ClaimOp[] };

export function createGraphLog(): ClaimGraphLog {
  return { version: 1, ops: [] };
}

export function appendOp(log: ClaimGraphLog, op: ClaimOp): ClaimGraphLog {
  const snappedLog = snapshotLog(log, 'type');
  const snappedOp = snapshotOp(op, 'type');
  return { version: 1, ops: [...snappedLog.ops, snappedOp] };
}

export function mergeClaimGraphLogs(
  a: ClaimGraphLog,
  b: ClaimGraphLog
): ClaimGraphLog {
  const snappedA = snapshotLog(a, 'type');
  const snappedB = snapshotLog(b, 'type');
  return {
    version: 1,
    ops: [...snappedA.ops, ...snappedB.ops].sort(compareOps),
  };
}

export function serializeClaimGraphLog(log: ClaimGraphLog): Uint8Array {
  const snapped = snapshotLog(log, 'type');
  return new TextEncoder().encode(
    JSON.stringify({ version: 1, ops: [...snapped.ops].sort(compareOps) })
  );
}

export function deserializeClaimGraphLog(data: Uint8Array): ClaimGraphLog {
  const bytes = snapshotUint8Array(data);
  let parsed: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Invalid ClaimGraphLog payload');
  }
  assertNoOwnProto(parsed);
  const snapped = snapshotLog(parsed, 'payload');
  return { version: 1, ops: [...snapped.ops].sort(compareOps) };
}

export function applyClaimGraphLog(
  graphOrPack: ClaimGraph | Pack,
  log: ClaimGraphLog
): ClaimGraph {
  if (!isPlainObjectCore(graphOrPack)) {
    throw new TypeError('Invalid ClaimGraph or Pack');
  }
  const snappedLog = snapshotLog(log, 'type');
  const baseGraph = isPack(graphOrPack)
    ? (graphOrPack.claimGraph ?? { version: 1 as const, nodes: [], edges: [] })
    : graphOrPack;

  const nodeById = new Map<string, ClaimNode>(
    baseGraph.nodes.map((n) => [
      n.id,
      { ...n, props: n.props ? { ...n.props } : undefined },
    ])
  );
  const edgeById = new Map<string, ClaimEdge>(
    baseGraph.edges.map((e) => [
      e.id,
      { ...e, evidence: canonicalEvidence(e.evidence) },
    ])
  );

  const nodeStamp = new Map<string, [number, string]>();
  const addStamp = new Map<string, [number, string]>();
  for (const [edgeId, edge] of edgeById) {
    if (typeof edge.ts === 'number' && Number.isFinite(edge.ts)) {
      addStamp.set(edgeId, [
        edge.ts,
        typeof edge.actor === 'string' ? edge.actor : '',
      ]);
    }
  }
  const tombstoneStamp = new Map<string, [number, string]>();

  for (const op of [...snappedLog.ops].sort(compareOps)) {
    if (op.op === 'upsert_node') {
      const label = normalizeClaimLabel(op.label);
      const id = op.id || computeNodeId(label);
      const prev = nodeStamp.get(id);
      if (!prev || compareStamp([op.ts, op.actor], prev) >= 0) {
        nodeStamp.set(id, [op.ts, op.actor]);
        nodeById.set(id, {
          id,
          label,
          props: op.props ? { ...op.props } : undefined,
        });
      }
      continue;
    }

    if (op.op === 'add_edge') {
      const evidence = canonicalEvidence(op.evidence);
      const edgeId = computeEdgeId(op.from, op.p, op.to, evidence);
      const prevAdd = addStamp.get(edgeId);
      const existing = edgeById.get(edgeId);
      const mergedEvidence = canonicalEvidence([
        ...(existing?.evidence ?? []),
        ...evidence,
      ]);
      if (!prevAdd || compareStamp([op.ts, op.actor], prevAdd) >= 0) {
        addStamp.set(edgeId, [op.ts, op.actor]);
        edgeById.set(edgeId, {
          id: edgeId,
          from: op.from,
          p: op.p,
          to: op.to,
          evidence: mergedEvidence,
          actor: op.actor,
          ts: op.ts,
        });
      } else if (existing) {
        edgeById.set(edgeId, {
          ...existing,
          evidence: mergedEvidence,
        });
      }
      continue;
    }

    const prev = tombstoneStamp.get(op.edgeId);
    if (!prev || compareStamp([op.ts, op.actor], prev) >= 0) {
      tombstoneStamp.set(op.edgeId, [op.ts, op.actor]);
    }
  }

  for (const [edgeId, edge] of edgeById) {
    const add = addStamp.get(edgeId) ?? [-Infinity, ''];
    const tomb = tombstoneStamp.get(edgeId);
    if (tomb && compareStamp(tomb, add) > 0) {
      edgeById.delete(edgeId);
      continue;
    }
    if (!nodeById.has(edge.from)) {
      nodeById.set(edge.from, { id: edge.from, label: edge.from });
    }
    if (!nodeById.has(edge.to)) {
      nodeById.set(edge.to, { id: edge.to, label: edge.to });
    }
  }

  return finalizeGraph({
    version: 1,
    nodes: [...nodeById.values()],
    edges: [...edgeById.values()],
  });
}

function compareOps(a: ClaimOp, b: ClaimOp): number {
  if (a.ts !== b.ts) return a.ts - b.ts;
  const actorCmp = cmpStr(a.actor, b.actor);
  if (actorCmp !== 0) return actorCmp;
  return cmpStr(stableSerializeOp(a), stableSerializeOp(b));
}

function stablePropsJson(props: Record<string, string> | undefined): string {
  if (!props) return '{}';
  const keys = OBJ_KEYS(props).sort(cmpStr);
  const out: Record<string, string> = {};
  for (let i = 0; i < keys.length; i += 1) {
    out[keys[i]] = props[keys[i]];
  }
  return JSON.stringify(out);
}

function stableSerializeOp(op: ClaimOp): string {
  if (op.op === 'upsert_node') {
    return `upsert_node|${op.id || ''}|${normalizeClaimLabel(op.label)}|${stablePropsJson(op.props)}`;
  }
  if (op.op === 'add_edge') {
    return `add_edge|${op.from}|${op.p}|${op.to}|${canonicalEvidence(op.evidence).join(',')}`;
  }
  return `tombstone_edge|${op.edgeId}`;
}

function compareStamp(a: [number, string], b: [number, string]): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  return compareText(a[1], b[1]);
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isPack(input: ClaimGraph | Pack): input is Pack {
  return Boolean((input as Pack).meta && (input as Pack).blocks);
}
