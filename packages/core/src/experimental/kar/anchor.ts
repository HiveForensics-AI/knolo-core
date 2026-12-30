import { digest } from './canonicalize.js';
import { KarError, type AnchorSpec, type WitnessRecord } from './types.js';

export type AnchorCommitment = {
  mode: 'recompute' | 'supplied' | null;
  procedure: string | null;
  witness: WitnessRecord[] | null;
  nodes: string[];
};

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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (HAS_OWN.call(value, Symbol.toStringTag)) return false;
    const proto = GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function readOwnField(
  record: Record<string, unknown>,
  key: string,
  errMsg: string
): unknown {
  try {
    const desc = GET_OWN_PROPERTY_DESCRIPTOR(record, key);
    if (!desc) return undefined;
    if (HAS_OWN.call(desc, 'value')) return desc.value;
    if (typeof desc.get === 'function') {
      return REFLECT_APPLY(desc.get, record, []);
    }
    return undefined;
  } catch {
    throw new KarError('KAR_PLAN_INVALID', errMsg);
  }
}

function readArrayLength(raw: unknown[], errNotArray: string): unknown {
  try {
    return raw.length;
  } catch {
    throw new KarError('KAR_PLAN_INVALID', errNotArray);
  }
}

function hasOwnIndex(
  raw: unknown[],
  index: number,
  errNotArray: string
): boolean {
  try {
    return HAS_OWN.call(raw, index);
  } catch {
    throw new KarError('KAR_PLAN_INVALID', errNotArray);
  }
}

function snapshotDenseArray(
  raw: unknown,
  errNotArray: string,
  errSparse: string,
  errMutated: string
): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(raw);
  } catch {
    throw new KarError('KAR_PLAN_INVALID', errNotArray);
  }
  if (!isArr) {
    throw new KarError('KAR_PLAN_INVALID', errNotArray);
  }
  const arr = raw as unknown[];
  const len = readArrayLength(arr, errNotArray);
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new KarError('KAR_PLAN_INVALID', errNotArray);
  }
  if (len > 0) {
    if (
      !hasOwnIndex(arr, 0, errNotArray) ||
      !hasOwnIndex(arr, len - 1, errNotArray)
    ) {
      throw new KarError('KAR_PLAN_INVALID', errSparse);
    }
    if (len > 2) {
      let namesLen = 0;
      try {
        namesLen = GET_OWN_PROPERTY_NAMES(arr).length;
      } catch {
        throw new KarError('KAR_PLAN_INVALID', errNotArray);
      }
      if (namesLen - 1 < len) {
        throw new KarError('KAR_PLAN_INVALID', errSparse);
      }
    }
  }
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!Object.is(readArrayLength(arr, errNotArray), len)) {
      throw new KarError('KAR_PLAN_INVALID', errMutated);
    }
    if (!hasOwnIndex(arr, i, errNotArray)) {
      throw new KarError('KAR_PLAN_INVALID', errSparse);
    }
    let item: unknown;
    try {
      item = arr[i];
    } catch {
      throw new KarError('KAR_PLAN_INVALID', errNotArray);
    }
    if (!Object.is(readArrayLength(arr, errNotArray), len)) {
      throw new KarError('KAR_PLAN_INVALID', errMutated);
    }
    out.push(item);
  }
  if (!Object.is(readArrayLength(arr, errNotArray), len)) {
    throw new KarError('KAR_PLAN_INVALID', errMutated);
  }
  return out;
}

function assertNodeIds(nodeIds: unknown): { has(id: string): boolean } {
  if (!nodeIds || typeof nodeIds !== 'object') {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR nodeIds must expose a has() lookup.'
    );
  }
  let hasFn: unknown;
  try {
    hasFn = (nodeIds as { has?: unknown }).has;
  } catch {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR nodeIds must expose a has() lookup.'
    );
  }
  if (typeof hasFn !== 'function') {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR nodeIds must expose a has() lookup.'
    );
  }
  return {
    has(id: string): boolean {
      return Boolean(REFLECT_APPLY(hasFn as Function, nodeIds, [id]));
    },
  };
}

function validateWitnessRecords(rawWitness: unknown): WitnessRecord[] {
  const errNotArray = 'KAR supplied anchor witness must be an array.';
  const errSparse =
    'KAR supplied anchor witness must not contain sparse holes.';
  const errMutated = 'KAR supplied anchor witness mutated during validation.';
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(rawWitness);
  } catch {
    throw new KarError('KAR_PLAN_INVALID', errNotArray);
  }
  if (!isArr) {
    throw new KarError('KAR_PLAN_INVALID', errNotArray);
  }
  const arr = rawWitness as unknown[];
  const len = readArrayLength(arr, errNotArray);
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new KarError('KAR_PLAN_INVALID', errNotArray);
  }
  if (len > 0) {
    if (
      !hasOwnIndex(arr, 0, errNotArray) ||
      !hasOwnIndex(arr, len - 1, errNotArray)
    ) {
      throw new KarError('KAR_PLAN_INVALID', errSparse);
    }
    if (len > 2) {
      let namesLen = 0;
      try {
        namesLen = GET_OWN_PROPERTY_NAMES(arr).length;
      } catch {
        throw new KarError('KAR_PLAN_INVALID', errNotArray);
      }
      if (namesLen - 1 < len) {
        throw new KarError('KAR_PLAN_INVALID', errSparse);
      }
    }
  }
  const witness: WitnessRecord[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!Object.is(readArrayLength(arr, errNotArray), len)) {
      throw new KarError('KAR_PLAN_INVALID', errMutated);
    }
    if (!hasOwnIndex(arr, i, errNotArray)) {
      throw new KarError('KAR_PLAN_INVALID', errSparse);
    }
    let record: unknown;
    try {
      record = arr[i];
    } catch {
      throw new KarError('KAR_PLAN_INVALID', errNotArray);
    }
    if (!Object.is(readArrayLength(arr, errNotArray), len)) {
      throw new KarError('KAR_PLAN_INVALID', errMutated);
    }
    if (!isPlainRecord(record)) {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR witness record must be an object.'
      );
    }
    const nodeId = readOwnField(
      record,
      'nodeId',
      'KAR witness record nodeId could not be read.'
    );
    if (!Object.is(readArrayLength(arr, errNotArray), len)) {
      throw new KarError('KAR_PLAN_INVALID', errMutated);
    }
    if (typeof nodeId !== 'string') {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR witness record nodeId must be a string.'
      );
    }
    const copy: WitnessRecord = { nodeId };
    const queryTerm = readOwnField(
      record,
      'queryTerm',
      'KAR witness record queryTerm could not be read.'
    );
    if (!Object.is(readArrayLength(arr, errNotArray), len)) {
      throw new KarError('KAR_PLAN_INVALID', errMutated);
    }
    if (queryTerm !== undefined) {
      if (typeof queryTerm !== 'string') {
        throw new KarError(
          'KAR_PLAN_INVALID',
          'KAR witness record queryTerm must be a string.'
        );
      }
      copy.queryTerm = queryTerm;
    }
    witness.push(copy);
  }
  if (!Object.is(readArrayLength(arr, errNotArray), len)) {
    throw new KarError('KAR_PLAN_INVALID', errMutated);
  }
  return witness;
}

export function anchorRoot(commitment: AnchorCommitment): string {
  if (!isPlainRecord(commitment)) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor commitment must be an object.'
    );
  }
  const mode = readOwnField(
    commitment,
    'mode',
    'KAR anchor commitment mode could not be read.'
  );
  if (mode !== 'recompute' && mode !== 'supplied' && mode !== null) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor commitment mode must be "recompute", "supplied", or null.'
    );
  }
  const procedure = readOwnField(
    commitment,
    'procedure',
    'KAR anchor commitment procedure could not be read.'
  );
  if (procedure !== null && typeof procedure !== 'string') {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor commitment procedure must be a string or null.'
    );
  }
  const rawWitness = readOwnField(
    commitment,
    'witness',
    'KAR anchor commitment witness could not be read.'
  );
  const witness =
    rawWitness === null ? null : validateWitnessRecords(rawWitness);
  const rawNodes = readOwnField(
    commitment,
    'nodes',
    'KAR anchor commitment nodes could not be read.'
  );
  const rawNodeItems = snapshotDenseArray(
    rawNodes,
    'KAR anchor commitment nodes must be an array.',
    'KAR anchor commitment nodes must be a dense string array.',
    'KAR anchor commitment nodes mutated during validation.'
  );
  const nodes: string[] = [];
  for (let i = 0; i < rawNodeItems.length; i += 1) {
    const node = rawNodeItems[i];
    if (typeof node !== 'string') {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR anchor commitment nodes must be a dense string array.'
      );
    }
    nodes.push(node);
  }
  if (
    mode === null &&
    (procedure !== null || witness !== null || nodes.length !== 0)
  ) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR null anchor commitment must have null procedure, null witness, and empty nodes.'
    );
  }
  if (
    mode === 'recompute' &&
    (typeof procedure !== 'string' || witness !== null)
  ) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR recompute anchor commitment must have string procedure and null witness.'
    );
  }
  if (mode === 'supplied' && (procedure !== null || witness === null)) {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR supplied anchor commitment must have null procedure and witness array.'
    );
  }
  return digest({ mode, procedure, witness, nodes });
}

export function memberIdAnchors(
  query: string,
  nodeIds: { has(id: string): boolean }
): string[] {
  if (typeof query !== 'string') {
    throw new KarError('KAR_PLAN_INVALID', 'KAR query must be a string.');
  }
  const lookup = assertNodeIds(nodeIds);
  const found = new Set<string>();
  for (const token of query.split(/[^A-Za-z0-9_:-]+/)) {
    if (token.length > 0 && lookup.has(token)) found.add(token);
  }
  return [...found].sort();
}

export function resolveAnchor(
  query: string,
  nodeIds: { has(id: string): boolean },
  anchor: AnchorSpec
): {
  commitment: AnchorCommitment;
  rejected: boolean;
} {
  if (typeof query !== 'string') {
    throw new KarError('KAR_PLAN_INVALID', 'KAR query must be a string.');
  }
  const lookup = assertNodeIds(nodeIds);
  if (!isPlainRecord(anchor)) {
    throw new KarError('KAR_PLAN_INVALID', 'KAR anchor must be an object.');
  }
  const mode = readOwnField(
    anchor,
    'mode',
    'KAR anchor mode could not be read.'
  );
  if (mode === 'recompute') {
    const procedure = readOwnField(
      anchor,
      'procedure',
      'KAR recompute anchor procedure could not be read.'
    );
    if (typeof procedure !== 'string') {
      throw new KarError(
        'KAR_PLAN_INVALID',
        'KAR recompute anchor procedure must be a string.'
      );
    }
    const nodes =
      procedure === 'member-id-v1' ? memberIdAnchors(query, lookup) : [];
    return {
      commitment: { mode: 'recompute', procedure, witness: null, nodes },
      rejected: false,
    };
  }
  if (mode !== 'supplied') {
    throw new KarError(
      'KAR_PLAN_INVALID',
      'KAR anchor mode must be "recompute" or "supplied".'
    );
  }
  const rawWitness = readOwnField(
    anchor,
    'witness',
    'KAR supplied anchor witness could not be read.'
  );
  const witness = validateWitnessRecords(rawWitness);
  witness.sort((a, b) => {
    if (a.nodeId !== b.nodeId) return a.nodeId < b.nodeId ? -1 : 1;
    const aHas = a.queryTerm !== undefined ? 1 : 0;
    const bHas = b.queryTerm !== undefined ? 1 : 0;
    if (aHas !== bHas) return aHas - bHas;
    const left = a.queryTerm ?? '';
    const right = b.queryTerm ?? '';
    return left < right ? -1 : left > right ? 1 : 0;
  });
  const nodes = [...new Set(witness.map((record) => record.nodeId))].sort();
  return {
    commitment: { mode: 'supplied', procedure: null, witness, nodes },
    rejected: nodes.some((id) => !lookup.has(id)),
  };
}
