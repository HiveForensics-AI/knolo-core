import {
  canonicalCbor,
  digestDomain,
  type CborValue,
} from '../knowledge_image_v5.js';
import { KiteError } from './errors.js';
import type { KiteWorld } from './types.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const GET_OWN_PROPERTY_NAMES = Object.getOwnPropertyNames;
const GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const GET_PROTOTYPE_OF = Object.getPrototypeOf;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const OBJECT_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const REGEXP_PROTO = RegExp.prototype;
const NOOP = (): void => {};
const SENTINEL_TARGET = {};

type NodeUtilTypes = {
  isNativeError?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
};

type BrandProbe = {
  fn: Function;
  args: readonly unknown[];
};

function loadNodeUtilTypes(): NodeUtilTypes | undefined {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (typeof proc?.getBuiltinModule !== 'function') return undefined;
    const utilMod = proc.getBuiltinModule('node:util') as
      { types?: NodeUtilTypes } | undefined;
    if (utilMod && typeof utilMod.types === 'object' && utilMod.types) {
      return utilMod.types;
    }
    const utilTypes = proc.getBuiltinModule('node:util/types') as
      NodeUtilTypes | undefined;
    return utilTypes && typeof utilTypes === 'object' ? utilTypes : undefined;
  } catch {
    return undefined;
  }
}

function getGetter(
  proto: object | null | undefined,
  prop: string
): Function | undefined {
  if (!proto) return undefined;
  return GET_OWN_PROPERTY_DESCRIPTOR(proto, prop)?.get;
}

function pushProbe(
  out: BrandProbe[],
  fn: Function | undefined,
  args: readonly unknown[] = []
): void {
  if (typeof fn === 'function') {
    out.push({ fn, args });
  }
}

const INTL_OBJ =
  typeof Intl === 'object' && Intl !== null
    ? (Intl as unknown as Record<string, { prototype?: object } | undefined>)
    : undefined;

function getIntlMethod(name: string, prop: string): Function | undefined {
  const ctor = INTL_OBJ?.[name];
  const proto = ctor?.prototype as Record<string, unknown> | undefined;
  return typeof proto?.[prop] === 'function'
    ? (proto[prop] as Function)
    : undefined;
}

function getIntlGetter(name: string, prop: string): Function | undefined {
  const ctor = INTL_OBJ?.[name];
  return ctor?.prototype ? getGetter(ctor.prototype, prop) : undefined;
}

const HOST_BRAND_SYMBOLS: symbol[] = (() => {
  const syms = new Set<symbol>();
  const collect = (factory: () => object): void => {
    try {
      const sample = factory();
      for (const sym of GET_OWN_PROPERTY_SYMBOLS(sample)) {
        syms.add(sym);
      }
    } catch {
      // Optional host API unavailable.
    }
  };
  if (typeof EventTarget === 'function') collect(() => new EventTarget());
  if (typeof Event === 'function') collect(() => new Event('x'));
  if (typeof ReadableStream === 'function') collect(() => new ReadableStream());
  if (typeof WritableStream === 'function') collect(() => new WritableStream());
  if (typeof TransformStream === 'function') {
    collect(() => new TransformStream());
  }
  if (typeof FormData === 'function') collect(() => new FormData());
  if (typeof Response === 'function') collect(() => new Response(''));
  if (typeof Request === 'function') {
    collect(() => new Request('https://example.com'));
  }
  if (typeof AbortController === 'function') {
    collect(() => new AbortController());
    collect(() => new AbortController().signal);
  }
  if (typeof Blob === 'function') collect(() => new Blob([]));
  return [...syms];
})();

const HEADERS_SYM_GETTERS: Function[] = (() => {
  const out: Function[] = [];
  if (typeof Headers === 'function') {
    try {
      for (const sym of GET_OWN_PROPERTY_SYMBOLS(Headers.prototype)) {
        const getter = GET_OWN_PROPERTY_DESCRIPTOR(Headers.prototype, sym)?.get;
        if (typeof getter === 'function') out.push(getter);
      }
    } catch {
      // Optional host API unavailable.
    }
  }
  return out;
})();

const NODE_UTIL_TYPES = loadNodeUtilTypes();
const NODE_UTIL_CHECKS: Array<(value: unknown) => boolean> | null =
  NODE_UTIL_TYPES
    ? ([
        NODE_UTIL_TYPES.isNativeError,
        NODE_UTIL_TYPES.isDate,
        NODE_UTIL_TYPES.isMap,
        NODE_UTIL_TYPES.isSet,
        NODE_UTIL_TYPES.isRegExp,
        NODE_UTIL_TYPES.isPromise,
        NODE_UTIL_TYPES.isWeakMap,
        NODE_UTIL_TYPES.isWeakSet,
        NODE_UTIL_TYPES.isBoxedPrimitive,
        NODE_UTIL_TYPES.isAnyArrayBuffer,
        NODE_UTIL_TYPES.isArrayBufferView,
        NODE_UTIL_TYPES.isArgumentsObject,
        NODE_UTIL_TYPES.isGeneratorObject,
        NODE_UTIL_TYPES.isMapIterator,
        NODE_UTIL_TYPES.isSetIterator,
        NODE_UTIL_TYPES.isModuleNamespaceObject,
        NODE_UTIL_TYPES.isCryptoKey,
        NODE_UTIL_TYPES.isKeyObject,
        NODE_UTIL_TYPES.isExternal,
      ].filter((fn) => typeof fn === 'function') as Array<
        (value: unknown) => boolean
      >)
    : null;

const ALWAYS_BRAND_PROBES: BrandProbe[] = [];
const FALLBACK_BRAND_PROBES: BrandProbe[] = [];

if (typeof WeakRef === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, WeakRef.prototype.deref);
}
if (typeof FinalizationRegistry === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, FinalizationRegistry.prototype.unregister, [
    SENTINEL_TARGET,
  ]);
}
if (typeof URL === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(URL.prototype, 'href'));
}
if (typeof URLSearchParams === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, URLSearchParams.prototype.has, ['']);
}
pushProbe(
  ALWAYS_BRAND_PROBES,
  (GET_PROTOTYPE_OF([][Symbol.iterator]()) as { next?: Function } | null)?.next
);
pushProbe(
  ALWAYS_BRAND_PROBES,
  (GET_PROTOTYPE_OF(''[Symbol.iterator]()) as { next?: Function } | null)?.next
);
pushProbe(
  ALWAYS_BRAND_PROBES,
  (GET_PROTOTYPE_OF(''.matchAll(/a/g)) as { next?: Function } | null)?.next
);
if (typeof DOMException === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(DOMException.prototype, 'name'));
}
if (typeof AbortController === 'function') {
  pushProbe(
    ALWAYS_BRAND_PROBES,
    getGetter(AbortController.prototype, 'signal')
  );
}
if (typeof AbortSignal === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(AbortSignal.prototype, 'aborted'));
}
if (typeof EventTarget === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, EventTarget.prototype.removeEventListener, [
    '__knolo_probe__',
    NOOP,
  ]);
}
if (typeof Event === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Event.prototype, 'type'));
}
if (typeof ReadableStream === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(ReadableStream.prototype, 'locked'));
}
if (typeof WritableStream === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(WritableStream.prototype, 'locked'));
}
if (typeof TransformStream === 'function') {
  pushProbe(
    ALWAYS_BRAND_PROBES,
    getGetter(TransformStream.prototype, 'readable')
  );
}
if (typeof Headers === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, Headers.prototype.has, ['x']);
  for (const getter of HEADERS_SYM_GETTERS) {
    pushProbe(ALWAYS_BRAND_PROBES, getter);
  }
}
if (typeof FormData === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, FormData.prototype.has, ['x']);
}
if (typeof Response === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Response.prototype, 'status'));
}
if (typeof Request === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Request.prototype, 'url'));
}
if (typeof Blob === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(Blob.prototype, 'size'));
}
if (typeof TextEncoder === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(TextEncoder.prototype, 'encoding'));
}
if (typeof TextDecoder === 'function') {
  pushProbe(ALWAYS_BRAND_PROBES, getGetter(TextDecoder.prototype, 'encoding'));
}
for (const intlName of [
  'DateTimeFormat',
  'NumberFormat',
  'Collator',
  'PluralRules',
  'RelativeTimeFormat',
  'ListFormat',
  'Segmenter',
  'DisplayNames',
]) {
  pushProbe(ALWAYS_BRAND_PROBES, getIntlMethod(intlName, 'resolvedOptions'));
}
pushProbe(ALWAYS_BRAND_PROBES, getIntlGetter('Locale', 'baseName'));

if (!NODE_UTIL_CHECKS || NODE_UTIL_CHECKS.length === 0) {
  pushProbe(
    FALLBACK_BRAND_PROBES,
    getGetter(ArrayBuffer.prototype, 'byteLength')
  );
  if (typeof SharedArrayBuffer === 'function') {
    pushProbe(
      FALLBACK_BRAND_PROBES,
      getGetter(SharedArrayBuffer.prototype, 'byteLength')
    );
  }
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(DataView.prototype, 'byteLength'));
  pushProbe(FALLBACK_BRAND_PROBES, Date.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(RegExp.prototype, 'source'));
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(Map.prototype, 'size'));
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(Set.prototype, 'size'));
  pushProbe(FALLBACK_BRAND_PROBES, WeakMap.prototype.has, [SENTINEL_TARGET]);
  pushProbe(FALLBACK_BRAND_PROBES, WeakSet.prototype.has, [SENTINEL_TARGET]);
  pushProbe(FALLBACK_BRAND_PROBES, String.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, Number.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, Boolean.prototype.valueOf);
  if (typeof BigInt === 'function') {
    pushProbe(FALLBACK_BRAND_PROBES, BigInt.prototype.valueOf);
  }
  pushProbe(FALLBACK_BRAND_PROBES, Symbol.prototype.valueOf);
  pushProbe(FALLBACK_BRAND_PROBES, Promise.prototype.then, [NOOP, NOOP]);
  pushProbe(FALLBACK_BRAND_PROBES, getGetter(Error.prototype, 'stack'));
  pushProbe(
    FALLBACK_BRAND_PROBES,
    (GET_PROTOTYPE_OF(new Map().entries()) as { next?: Function } | null)?.next
  );
  pushProbe(
    FALLBACK_BRAND_PROBES,
    (GET_PROTOTYPE_OF(new Set().values()) as { next?: Function } | null)?.next
  );
  const genProto = GET_PROTOTYPE_OF(
    (function* () {
      yield undefined;
    })()
  ) as { return?: Function } | null;
  pushProbe(FALLBACK_BRAND_PROBES, genProto?.return, [undefined]);
}

function runBrandProbes(probes: readonly BrandProbe[], value: object): boolean {
  if (probes.length === 0) return false;
  const errCtor = Error as unknown as { stackTraceLimit?: number };
  const limitDesc = GET_OWN_PROPERTY_DESCRIPTOR(Error, 'stackTraceLimit');
  const canAdjustLimit = Boolean(
    limitDesc && HAS_OWN.call(limitDesc, 'value') && limitDesc.writable
  );
  const prevLimit = canAdjustLimit ? errCtor.stackTraceLimit : undefined;
  if (canAdjustLimit) {
    errCtor.stackTraceLimit = 0;
  }
  try {
    for (let i = 0; i < probes.length; i += 1) {
      const probe = probes[i];
      try {
        REFLECT_APPLY(probe.fn, value, probe.args);
        return true;
      } catch {
        // Expected when value lacks the probed internal slot.
      }
    }
    return false;
  } finally {
    if (canAdjustLimit) {
      errCtor.stackTraceLimit = prevLimit;
    }
  }
}

function hasBuiltinBrand(value: object): boolean {
  if (ARRAY_BUFFER_IS_VIEW(value) || value === REGEXP_PROTO) return true;
  if (value instanceof Error) return true;
  for (let i = 0; i < HOST_BRAND_SYMBOLS.length; i += 1) {
    if (HAS_OWN.call(value, HOST_BRAND_SYMBOLS[i])) return true;
  }
  if (NODE_UTIL_CHECKS && NODE_UTIL_CHECKS.length > 0) {
    for (let i = 0; i < NODE_UTIL_CHECKS.length; i += 1) {
      if (NODE_UTIL_CHECKS[i](value)) return true;
    }
  } else if (runBrandProbes(FALLBACK_BRAND_PROBES, value)) {
    return true;
  }
  return runBrandProbes(ALWAYS_BRAND_PROBES, value);
}

function isKiteError(error: unknown): error is KiteError {
  try {
    return error instanceof KiteError;
  } catch {
    return false;
  }
}

function assertRecord(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be an object.`,
      path
    );
  }
  try {
    if (ARRAY_IS_ARRAY(value)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path} must be an object.`,
        path
      );
    }
    if (HAS_OWN.call(value, Symbol.toStringTag)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path} must be a plain object.`,
        path
      );
    }
    const proto = GET_PROTOTYPE_OF(value);
    if (
      (proto !== Object.prototype && proto !== null) ||
      OBJECT_TO_STRING.call(value) !== '[object Object]' ||
      hasBuiltinBrand(value)
    ) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path} must be a plain object.`,
        path
      );
    }
  } catch (error) {
    if (isKiteError(error)) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be a plain object.`,
      path,
      error
    );
  }
  return value as Record<string, unknown>;
}

function ownField(
  record: Record<string, unknown>,
  key: string,
  path: string
): unknown {
  try {
    const desc = GET_OWN_PROPERTY_DESCRIPTOR(record, key);
    if (!desc) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path} must be an own property.`,
        path
      );
    }
    if (HAS_OWN.call(desc, 'value')) {
      return desc.value;
    }
    if (typeof desc.get === 'function') {
      return REFLECT_APPLY(desc.get, record, []);
    }
    return undefined;
  } catch (error) {
    if (isKiteError(error)) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} could not be read.`,
      path,
      error
    );
  }
}

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 >= value.length) return true;
      const next = value.charCodeAt(i + 1);
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function assertString(value: unknown, path: string): string {
  if (typeof value !== 'string') {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be a string.`,
      path
    );
  }
  if (value.includes('\u0000') || hasLoneSurrogate(value)) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must not contain NUL bytes or lone surrogates.`,
      path
    );
  }
  return value;
}

function assertNullableString(value: unknown, path: string): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be a string or null.`,
      path
    );
  }
  return assertString(value, path);
}

function assertBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be a boolean.`,
      path
    );
  }
  return value;
}

function assertBoundInt(value: unknown, path: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < 0
  ) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be a non-negative safe integer.`,
      path
    );
  }
  return value;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareStringArrays(
  a: readonly string[],
  b: readonly string[]
): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const cmp = compareStrings(a[i], b[i]);
    if (cmp !== 0) return cmp;
  }
  return a.length < b.length ? -1 : a.length > b.length ? 1 : 0;
}

function readArrayLength(arr: unknown[], path: string): unknown {
  try {
    return arr.length;
  } catch (error) {
    if (isKiteError(error)) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} could not be inspected.`,
      path,
      error
    );
  }
}

function hasOwnArrayIndex(
  arr: unknown[],
  index: number,
  path: string
): boolean {
  try {
    return HAS_OWN.call(arr, index);
  } catch (error) {
    if (isKiteError(error)) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} could not be inspected.`,
      path,
      error
    );
  }
}

function assertDenseArray(value: unknown, path: string): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch (error) {
    if (isKiteError(error)) throw error;
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be an array.`,
      path,
      error
    );
  }
  if (!isArr) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} must be an array.`,
      path
    );
  }
  const arr = value as unknown[];
  const length = readArrayLength(arr, path);
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    Object.is(length, -0)
  ) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} length must be a non-negative safe integer.`,
      path
    );
  }
  if (length > 0) {
    if (!hasOwnArrayIndex(arr, 0, path)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path}[0] must not be a sparse hole.`,
        `${path}.0`
      );
    }
    if (!hasOwnArrayIndex(arr, length - 1, path)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path}[${length - 1}] must not be a sparse hole.`,
        `${path}.${length - 1}`
      );
    }
    if (length > 2) {
      let ownNamesLen = 0;
      try {
        ownNamesLen = GET_OWN_PROPERTY_NAMES(arr).length;
      } catch (error) {
        if (isKiteError(error)) throw error;
        throw new KiteError(
          'KITE_GRAPH_INVALID',
          `${path} could not be inspected.`,
          path,
          error
        );
      }
      if (ownNamesLen - 1 < length) {
        throw new KiteError(
          'KITE_GRAPH_INVALID',
          `${path}[0] must not be a sparse hole.`,
          `${path}.0`
        );
      }
    }
  }
  const snapshot: unknown[] = [];
  for (let i = 0; i < length; i += 1) {
    if (!Object.is(readArrayLength(arr, path), length)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path} array length changed during validation.`,
        path
      );
    }
    if (!hasOwnArrayIndex(arr, i, path)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path}[${i}] must not be a sparse hole.`,
        `${path}.${i}`
      );
    }
    let item: unknown;
    try {
      item = arr[i];
    } catch (error) {
      if (isKiteError(error)) throw error;
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path}[${i}] could not be read.`,
        `${path}.${i}`,
        error
      );
    }
    if (!Object.is(readArrayLength(arr, path), length)) {
      throw new KiteError(
        'KITE_GRAPH_INVALID',
        `${path} array length changed during validation.`,
        path
      );
    }
    snapshot.push(item);
  }
  if (!Object.is(readArrayLength(arr, path), length)) {
    throw new KiteError(
      'KITE_GRAPH_INVALID',
      `${path} array length changed during validation.`,
      path
    );
  }
  return snapshot;
}

function assertStringList(value: unknown, path: string): string[] {
  return assertDenseArray(value, path).map((item, i) =>
    assertString(item, `${path}.${i}`)
  );
}

/**
 * InvarianceRoot commits the KITE inputs beside stateRoot.
 * It does not replace stateRoot or KARRoot.
 */
export function invarianceRoot(world: KiteWorld): string {
  return digestDomain('kite-invariance', canonicalCbor(invarianceValue(world)));
}

export function invarianceValue(world: KiteWorld): CborValue {
  const w = assertRecord(world, 'world');
  const boundsRecord = assertRecord(
    ownField(w, 'bounds', 'world.bounds'),
    'world.bounds'
  );
  const completenessRecord = assertRecord(
    ownField(w, 'completeness', 'world.completeness'),
    'world.completeness'
  );
  const rulesRecord = assertRecord(
    ownField(w, 'rules', 'world.rules'),
    'world.rules'
  );

  const rawObligations = assertDenseArray(
    ownField(w, 'obligations', 'world.obligations'),
    'world.obligations'
  ).map((raw, i) => {
    const p = `world.obligations.${i}`;
    const item = assertRecord(raw, p);
    return {
      hitIds: assertStringList(
        ownField(item, 'hitIds', `${p}.hitIds`),
        `${p}.hitIds`
      ),
      id: assertString(ownField(item, 'id', `${p}.id`), `${p}.id`),
      kind: assertString(ownField(item, 'kind', `${p}.kind`), `${p}.kind`),
      met: assertBoolean(ownField(item, 'met', `${p}.met`), `${p}.met`),
      sources: assertStringList(
        ownField(item, 'sources', `${p}.sources`),
        `${p}.sources`
      ).sort(compareStrings),
    };
  });
  rawObligations.sort(
    (a, b) =>
      compareStrings(a.id, b.id) ||
      compareStrings(a.kind, b.kind) ||
      (a.met === b.met ? 0 : a.met ? 1 : -1) ||
      compareStringArrays(a.sources, b.sources) ||
      compareStringArrays(a.hitIds, b.hitIds)
  );

  const changes = assertDenseArray(
    ownField(w, 'changes', 'world.changes'),
    'world.changes'
  ).map((raw, i) => {
    const p = `world.changes.${i}`;
    const change = assertRecord(raw, p);
    return {
      id: assertString(ownField(change, 'id', `${p}.id`), `${p}.id`),
      kind: assertString(ownField(change, 'kind', `${p}.kind`), `${p}.kind`),
      obligationId: assertString(
        ownField(change, 'obligationId', `${p}.obligationId`),
        `${p}.obligationId`
      ),
    };
  });

  const completeness = assertDenseArray(
    ownField(
      completenessRecord,
      'declarations',
      'world.completeness.declarations'
    ),
    'world.completeness.declarations'
  ).map((raw, i) => {
    const p = `world.completeness.declarations.${i}`;
    const item = assertRecord(raw, p);
    return {
      collection: assertString(
        ownField(item, 'collection', `${p}.collection`),
        `${p}.collection`
      ),
      id: assertString(ownField(item, 'id', `${p}.id`), `${p}.id`),
      signed: assertBoolean(
        ownField(item, 'signed', `${p}.signed`),
        `${p}.signed`
      ),
    };
  });
  completeness.sort(
    (a, b) =>
      compareStrings(a.id, b.id) ||
      compareStrings(a.collection, b.collection) ||
      (a.signed === b.signed ? 0 : a.signed ? 1 : -1)
  );

  const rulesCompleteness = assertDenseArray(
    ownField(rulesRecord, 'completeness', 'world.rules.completeness'),
    'world.rules.completeness'
  ).map((raw, i) => {
    const p = `world.rules.completeness.${i}`;
    const rule = assertRecord(raw, p);
    return {
      collection: assertString(
        ownField(rule, 'collection', `${p}.collection`),
        `${p}.collection`
      ),
      id: assertString(ownField(rule, 'id', `${p}.id`), `${p}.id`),
      obligationId: assertString(
        ownField(rule, 'obligationId', `${p}.obligationId`),
        `${p}.obligationId`
      ),
    };
  });
  rulesCompleteness.sort(
    (a, b) =>
      compareStrings(a.id, b.id) ||
      compareStrings(a.collection, b.collection) ||
      compareStrings(a.obligationId, b.obligationId)
  );

  const rulesConflicts = assertDenseArray(
    ownField(rulesRecord, 'conflicts', 'world.rules.conflicts'),
    'world.rules.conflicts'
  ).map((raw, i) => {
    const p = `world.rules.conflicts.${i}`;
    const pair = assertRecord(raw, p);
    return {
      left: assertString(ownField(pair, 'left', `${p}.left`), `${p}.left`),
      right: assertString(ownField(pair, 'right', `${p}.right`), `${p}.right`),
    };
  });
  rulesConflicts.sort(
    (a, b) => compareStrings(a.left, b.left) || compareStrings(a.right, b.right)
  );

  return {
    asOf: assertNullableString(ownField(w, 'asOf', 'world.asOf'), 'world.asOf'),
    bounds: {
      maxCounterfactualChanges: assertBoundInt(
        ownField(
          boundsRecord,
          'maxCounterfactualChanges',
          'world.bounds.maxCounterfactualChanges'
        ),
        'world.bounds.maxCounterfactualChanges'
      ),
      maxGraphNodes: assertBoundInt(
        ownField(boundsRecord, 'maxGraphNodes', 'world.bounds.maxGraphNodes'),
        'world.bounds.maxGraphNodes'
      ),
      maxRetrievals: assertBoundInt(
        ownField(boundsRecord, 'maxRetrievals', 'world.bounds.maxRetrievals'),
        'world.bounds.maxRetrievals'
      ),
      maxVariants: assertBoundInt(
        ownField(boundsRecord, 'maxVariants', 'world.bounds.maxVariants'),
        'world.bounds.maxVariants'
      ),
    },
    changes,
    completeness,
    format: assertString(ownField(w, 'format', 'world.format'), 'world.format'),
    obligations: rawObligations,
    question: assertString(
      ownField(w, 'question', 'world.question'),
      'world.question'
    ),
    rules: {
      completeness: rulesCompleteness,
      conflicts: rulesConflicts,
      format: assertString(
        ownField(rulesRecord, 'format', 'world.rules.format'),
        'world.rules.format'
      ),
      oppose: assertStringList(
        ownField(rulesRecord, 'oppose', 'world.rules.oppose'),
        'world.rules.oppose'
      ).sort(compareStrings),
      proposition: assertString(
        ownField(rulesRecord, 'proposition', 'world.rules.proposition'),
        'world.rules.proposition'
      ),
      require: assertStringList(
        ownField(rulesRecord, 'require', 'world.rules.require'),
        'world.rules.require'
      ).sort(compareStrings),
      support: assertStringList(
        ownField(rulesRecord, 'support', 'world.rules.support'),
        'world.rules.support'
      ).sort(compareStrings),
    },
    semanticRoot: assertNullableString(
      ownField(w, 'semanticRoot', 'world.semanticRoot'),
      'world.semanticRoot'
    ),
    stateRoot: assertString(
      ownField(w, 'stateRoot', 'world.stateRoot'),
      'world.stateRoot'
    ),
  };
}
