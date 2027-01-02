import { createKnowledgeImageV5 } from '../../../knowledge_image_v5.js';
import { createKarSession, evaluateKar } from '../session.js';
import { compileCegSource } from './compile.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';
import {
  compareText,
  domainPackRoot,
  instantiatePlanTemplate,
  type DomainPackV1,
} from './domain.js';
import { openEvidenceCatalog } from './catalog.js';
import { runRuleProducer } from './rules.js';

export type DomainFixture = {
  id: string;
  documents: Array<{
    source: string;
    text: string;
    meta?: Record<string, string>;
  }>;
  expect?: {
    concepts?: string[];
    relations?: Array<{ from: string; type: string; to: string }>;
    bindings?: Array<{
      concept: string;
      source: string;
      requirements: string[];
      authority?: number;
      validFrom?: string;
      validUntil?: string;
    }>;
    diagnosticCodes?: string[];
    kar?: { template: string; proposition: string; status: string };
  };
};

export type DomainTestReport = {
  ok: boolean;
  domainPackRoot: string;
  rules: number;
  matchedRules: string[];
  unmatchedRules: string[];
  proposalCount: number;
  diagnosticCount: number;
  fixtures: Array<{ id: string; ok: boolean; message: string }>;
};

const encoder = new TextEncoder();

const REFLECT_APPLY = Reflect.apply;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const NOOP = (): void => {};
const WEAK_PROBE: object = {};

type NodeUtilTypes = {
  isNativeError?(value: unknown): boolean;
  isDate?(value: unknown): boolean;
  isRegExp?(value: unknown): boolean;
  isMap?(value: unknown): boolean;
  isSet?(value: unknown): boolean;
  isPromise?(value: unknown): boolean;
  isWeakMap?(value: unknown): boolean;
  isWeakSet?(value: unknown): boolean;
  isBoxedPrimitive?(value: unknown): boolean;
  isAnyArrayBuffer?(value: unknown): boolean;
  isArrayBufferView?(value: unknown): boolean;
  isArgumentsObject?(value: unknown): boolean;
  isGeneratorObject?(value: unknown): boolean;
  isMapIterator?(value: unknown): boolean;
  isSetIterator?(value: unknown): boolean;
  isModuleNamespaceObject?(value: unknown): boolean;
  isExternal?(value: unknown): boolean;
  isKeyObject?(value: unknown): boolean;
  isCryptoKey?(value: unknown): boolean;
  isProxy?(value: unknown): boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (typeof proc?.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util') as
        { types?: NodeUtilTypes } | undefined;
      return mod?.types;
    }
  } catch {
    /* non-Node runtime */
  }
  return undefined;
})();

const TYPED_ARRAY_PROTO = OBJ_GET_PROTO(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLength =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const dataViewByteLengthGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const mapSizeGetter = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const setSizeGetter = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const dateValueOf = Date.prototype.valueOf;
const regExpSourceGetter = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const promiseThen = Promise.prototype.then;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;
const bigIntValueOf =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const weakRefDeref =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const finalizationUnregister =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const urlspToString =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const eventTargetRemoveListener =
  typeof EventTarget === 'function'
    ? EventTarget.prototype.removeEventListener
    : undefined;
const INSTANCE_BRAND_SYMBOLS: readonly symbol[] = (() => {
  const syms = new Set<symbol>();
  const factories: Array<() => object | undefined> = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : undefined),
    () => (typeof Headers === 'function' ? new Headers() : undefined),
    () => (typeof FormData === 'function' ? new FormData() : undefined),
    () => (typeof Response === 'function' ? new Response() : undefined),
    () =>
      typeof Request === 'function'
        ? new Request('https://example.invalid')
        : undefined,
  ];
  for (const make of factories) {
    try {
      const inst = make();
      if (inst && typeof inst === 'object') {
        for (const sym of Object.getOwnPropertySymbols(inst)) {
          syms.add(sym);
        }
      }
    } catch {
      /* ctor unavailable in this runtime */
    }
  }
  return [...syms];
})();
const arrayIterNext = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const stringIterNext = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const regexpStrIterNext = OBJ_GET_PROTO(''.matchAll(/a/g)).next;
const mapIterNext = OBJ_GET_PROTO(new Map()[Symbol.iterator]()).next;
const setIterNext = OBJ_GET_PROTO(new Set()[Symbol.iterator]()).next;
const genReturn = OBJ_GET_PROTO((function* () {})()).return;

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

function protoMethod(
  ctorName: string,
  method: string
): ((...args: never[]) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  const fn = proto[method];
  return typeof fn === 'function'
    ? (fn as (...args: never[]) => unknown)
    : undefined;
}

function protoSymbolGetters(
  ctorName: string
): Array<readonly [(...args: never[]) => unknown, readonly unknown[]]> {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return [];
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return [];
  const out: Array<
    readonly [(...args: never[]) => unknown, readonly unknown[]]
  > = [];
  for (const sym of Object.getOwnPropertySymbols(proto)) {
    const getter = Object.getOwnPropertyDescriptor(proto, sym)?.get;
    if (typeof getter === 'function') {
      out.push([getter as (...args: never[]) => unknown, []]);
    }
  }
  return out;
}

function intlMethod(
  ctorName: string,
  method: string
): ((this: unknown) => unknown) | undefined {
  if (typeof Intl !== 'object' || Intl === null) return undefined;
  const ctor = (Intl as unknown as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  const fn = proto[method];
  return typeof fn === 'function'
    ? (fn as (this: unknown) => unknown)
    : undefined;
}

function intlGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  if (typeof Intl !== 'object' || Intl === null) return undefined;
  const ctor = (Intl as unknown as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const FALLBACK_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [dateValueOf, []],
  [regExpSourceGetter, []],
  [mapSizeGetter, []],
  [setSizeGetter, []],
  [arrayBufferByteLengthGetter, []],
  [sharedArrayBufferByteLength, []],
  [dataViewByteLengthGetter, []],
  [weakMapHas, [WEAK_PROBE]],
  [weakSetHas, [WEAK_PROBE]],
  [numberValueOf, []],
  [stringValueOf, []],
  [booleanValueOf, []],
  [symbolValueOf, []],
  [bigIntValueOf, []],
  [mapIterNext, []],
  [setIterNext, []],
  [genReturn, []],
];

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [arrayIterNext, []],
  [stringIterNext, []],
  [regexpStrIterNext, []],
  [weakRefDeref, []],
  [finalizationUnregister, [WEAK_PROBE]],
  [urlspToString, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoMethod('Headers', 'has'), ['x']],
  ...protoSymbolGetters('Headers'),
  [protoMethod('FormData', 'has'), ['x']],
  ...protoSymbolGetters('FormData'),
  [protoGetter('Response', 'status'), []],
  ...protoSymbolGetters('Response'),
  [protoGetter('Request', 'url'), []],
  ...protoSymbolGetters('Request'),
  [protoGetter('AbortController', 'signal'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('Event', 'type'), []],
  [protoGetter('ReadableStream', 'locked'), []],
  [protoGetter('WritableStream', 'locked'), []],
  [protoGetter('TransformStream', 'readable'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
  [intlMethod('DateTimeFormat', 'resolvedOptions'), []],
  [intlMethod('NumberFormat', 'resolvedOptions'), []],
  [intlMethod('Collator', 'resolvedOptions'), []],
  [intlMethod('PluralRules', 'resolvedOptions'), []],
  [intlMethod('RelativeTimeFormat', 'resolvedOptions'), []],
  [intlMethod('ListFormat', 'resolvedOptions'), []],
  [intlMethod('Segmenter', 'resolvedOptions'), []],
  [intlMethod('DisplayNames', 'resolvedOptions'), []],
  [intlGetter('Locale', 'baseName'), []],
  [eventTargetRemoveListener, ['__knolo_probe__', NOOP]],
];

const SLOT_CLEARED_OBJECTS = new WeakSet<object>();
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_SET_ADD = WeakSet.prototype.add;

function runWithZeroStackTrace<T>(fn: () => T): T {
  let saved: unknown;
  let changed = false;
  try {
    const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
    if (
      desc &&
      REFLECT_APPLY(HAS_OWN, desc, ['value']) &&
      REFLECT_APPLY(HAS_OWN, desc, ['writable']) &&
      desc.writable === true
    ) {
      saved = desc.value;
      if (saved !== 0) {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = 0;
        changed = true;
      }
    }
  } catch {
    /* non-writable/frozen Error.stackTraceLimit */
  }
  try {
    return fn();
  } finally {
    if (changed) {
      try {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = saved;
      } catch {
        /* ignore */
      }
    }
  }
}

function handlePromiseRejection(value: object): void {
  try {
    const derived = REFLECT_APPLY(promiseThen, value, [NOOP, NOOP]) as
      Promise<unknown> | undefined;
    if (derived && typeof derived.catch === 'function') {
      derived.catch(NOOP);
    }
  } catch {
    /* not a native Promise */
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function defineOwnField(
  target: object,
  key: PropertyKey,
  value: unknown
): void {
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

function hasFallbackExoticBrand(value: object): boolean {
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  if (typedArrayTagGetter) {
    try {
      if (REFLECT_APPLY(typedArrayTagGetter, value, []) !== undefined) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  try {
    const derived = REFLECT_APPLY(promiseThen, value, [NOOP, NOOP]) as
      Promise<unknown> | undefined;
    if (derived && typeof derived.catch === 'function') {
      derived.catch(NOOP);
    }
    return true;
  } catch {
    /* not a Promise */
  }
  for (const [probe, args] of FALLBACK_BRAND_PROBES) {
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

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_BUFFER_IS_VIEW(value)) return true;
    if (hasOwn(value, Symbol.toStringTag) || Symbol.toStringTag in value) {
      return true;
    }
    for (const sym of INSTANCE_BRAND_SYMBOLS) {
      if (hasOwn(value, sym)) return true;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }

  let canCache = false;
  if (NODE_UTIL_TYPES !== undefined) {
    try {
      if (NODE_UTIL_TYPES.isPromise?.(value)) {
        handlePromiseRejection(value);
        return true;
      }
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isDate?.(value) ||
        NODE_UTIL_TYPES.isRegExp?.(value) ||
        NODE_UTIL_TYPES.isMap?.(value) ||
        NODE_UTIL_TYPES.isSet?.(value) ||
        NODE_UTIL_TYPES.isWeakMap?.(value) ||
        NODE_UTIL_TYPES.isWeakSet?.(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        NODE_UTIL_TYPES.isArrayBufferView?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        NODE_UTIL_TYPES.isKeyObject?.(value) ||
        NODE_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
      canCache = NODE_UTIL_TYPES.isProxy?.(value) === false;
    } catch {
      return true;
    }
  }

  if (canCache && REFLECT_APPLY(WEAK_SET_HAS, SLOT_CLEARED_OBJECTS, [value])) {
    return false;
  }

  const exotic = runWithZeroStackTrace(() => {
    if (NODE_UTIL_TYPES === undefined && hasFallbackExoticBrand(value)) {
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
  });

  if (exotic) return true;
  if (canCache) {
    REFLECT_APPLY(WEAK_SET_ADD, SLOT_CLEARED_OBJECTS, [value]);
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function readOwnField(record: Record<string, unknown>, key: string): unknown {
  try {
    return hasOwn(record, key) ? record[key] : undefined;
  } catch {
    throw new TypeError(`Field "${key}" could not be read.`);
  }
}

function readDenseArray(value: unknown, label: string): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new TypeError(`${label} must be a dense array.`);
  }
  const arr = value as unknown[];
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new TypeError(`${label} length is invalid.`);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError(`${label} length is invalid.`);
  }
  if (len > 0) {
    let hasFirst = false;
    let hasLast = false;
    try {
      hasFirst = hasOwn(arr, 0);
      hasLast = hasOwn(arr, len - 1);
    } catch {
      throw new TypeError(`${label} must not be sparse.`);
    }
    if (!hasFirst || !hasLast) {
      throw new TypeError(`${label} must not be sparse.`);
    }
  }
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    let curLen: unknown;
    let present = false;
    let item: unknown;
    let afterLen: unknown;
    try {
      curLen = arr.length;
      if (!Object.is(curLen, len)) {
        throw new TypeError(`${label} length mutated during traversal.`);
      }
      present = hasOwn(arr, i);
      if (!present) {
        throw new TypeError(`${label} must not be sparse.`);
      }
      item = arr[i];
      afterLen = arr.length;
    } catch (error) {
      if (error instanceof TypeError && error.message.startsWith(label)) {
        throw error;
      }
      throw new TypeError(`${label} could not be read.`);
    }
    if (!Object.is(afterLen, len)) {
      throw new TypeError(`${label} length mutated during traversal.`);
    }
    out.push(item);
  }
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new TypeError(`${label} length mutated during traversal.`);
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError(`${label} length mutated during traversal.`);
  }
  return out;
}

function readStringArray(value: unknown, label: string): string[] {
  const items = readDenseArray(value, label);
  const out: string[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (typeof item !== 'string') {
      throw new TypeError(`${label}[${i}] must be a string.`);
    }
    out.push(item);
  }
  return out;
}

function stringArraysEqual(
  left: readonly string[],
  right: readonly string[]
): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function snapshotMeta(rawMeta: unknown, label: string): Record<string, string> {
  if (rawMeta === undefined) return {};
  if (!isPlainRecord(rawMeta)) {
    throw new TypeError(`${label} must be a plain object.`);
  }
  let keys: string[];
  try {
    keys = Object.keys(rawMeta);
  } catch {
    throw new TypeError(`${label} could not be enumerated.`);
  }
  const out: Record<string, string> = {};
  for (const key of keys) {
    const val = readOwnField(rawMeta, key);
    if (typeof val !== 'string') {
      throw new TypeError(`${label}.${key} must be a string.`);
    }
    defineOwnField(out, key, val);
  }
  return out;
}

function snapshotFixture(raw: unknown, index: number): DomainFixture {
  const path = `fixtures[${index}]`;
  if (!isPlainRecord(raw)) {
    throw new TypeError(`${path} must be a plain object.`);
  }
  const id = readOwnField(raw, 'id');
  if (typeof id !== 'string' || id.length === 0) {
    throw new TypeError(`${path}.id must be a non-empty string.`);
  }
  const rawDocs = readDenseArray(
    readOwnField(raw, 'documents'),
    `${path}.documents`
  );
  const documents = rawDocs.map((doc, docIndex) => {
    const docPath = `${path}.documents[${docIndex}]`;
    if (!isPlainRecord(doc)) {
      throw new TypeError(`${docPath} must be a plain object.`);
    }
    const source = readOwnField(doc, 'source');
    const text = readOwnField(doc, 'text');
    if (typeof source !== 'string' || typeof text !== 'string') {
      throw new TypeError(`${docPath}.source and text must be strings.`);
    }
    const meta = snapshotMeta(readOwnField(doc, 'meta'), `${docPath}.meta`);
    return { source, text, meta };
  });

  const rawExpect = readOwnField(raw, 'expect');
  let expect: DomainFixture['expect'];
  if (rawExpect !== undefined) {
    if (!isPlainRecord(rawExpect)) {
      throw new TypeError(`${path}.expect must be a plain object.`);
    }
    expect = {};
    const concepts = readOwnField(rawExpect, 'concepts');
    if (concepts !== undefined) {
      expect.concepts = readStringArray(concepts, `${path}.expect.concepts`);
    }
    const relations = readOwnField(rawExpect, 'relations');
    if (relations !== undefined) {
      expect.relations = readDenseArray(
        relations,
        `${path}.expect.relations`
      ).map((rel, relIndex) => {
        const relPath = `${path}.expect.relations[${relIndex}]`;
        if (!isPlainRecord(rel))
          throw new TypeError(`${relPath} must be a plain object.`);
        const from = readOwnField(rel, 'from');
        const type = readOwnField(rel, 'type');
        const to = readOwnField(rel, 'to');
        if (
          typeof from !== 'string' ||
          typeof type !== 'string' ||
          typeof to !== 'string'
        ) {
          throw new TypeError(`${relPath} fields must be strings.`);
        }
        return { from, type, to };
      });
    }
    const bindings = readOwnField(rawExpect, 'bindings');
    if (bindings !== undefined) {
      expect.bindings = readDenseArray(bindings, `${path}.expect.bindings`).map(
        (b, bIndex) => {
          const bPath = `${path}.expect.bindings[${bIndex}]`;
          if (!isPlainRecord(b))
            throw new TypeError(`${bPath} must be a plain object.`);
          const concept = readOwnField(b, 'concept');
          const source = readOwnField(b, 'source');
          const requirements = readStringArray(
            readOwnField(b, 'requirements'),
            `${bPath}.requirements`
          );
          if (typeof concept !== 'string' || typeof source !== 'string') {
            throw new TypeError(`${bPath} concept and source must be strings.`);
          }
          const authority = readOwnField(b, 'authority');
          if (
            authority !== undefined &&
            (typeof authority !== 'number' ||
              !Number.isSafeInteger(authority) ||
              Object.is(authority, -0))
          ) {
            throw new TypeError(`${bPath}.authority must be a safe integer.`);
          }
          const validFrom = readOwnField(b, 'validFrom');
          if (validFrom !== undefined && typeof validFrom !== 'string') {
            throw new TypeError(`${bPath}.validFrom must be a string.`);
          }
          const validUntil = readOwnField(b, 'validUntil');
          if (validUntil !== undefined && typeof validUntil !== 'string') {
            throw new TypeError(`${bPath}.validUntil must be a string.`);
          }
          return {
            concept,
            source,
            requirements,
            ...(authority !== undefined ? { authority } : {}),
            ...(validFrom !== undefined ? { validFrom } : {}),
            ...(validUntil !== undefined ? { validUntil } : {}),
          };
        }
      );
    }
    const diagnosticCodes = readOwnField(rawExpect, 'diagnosticCodes');
    if (diagnosticCodes !== undefined) {
      expect.diagnosticCodes = readStringArray(
        diagnosticCodes,
        `${path}.expect.diagnosticCodes`
      );
    }
    const kar = readOwnField(rawExpect, 'kar');
    if (kar !== undefined) {
      if (!isPlainRecord(kar))
        throw new TypeError(`${path}.expect.kar must be a plain object.`);
      const template = readOwnField(kar, 'template');
      const proposition = readOwnField(kar, 'proposition');
      const status = readOwnField(kar, 'status');
      if (
        typeof template !== 'string' ||
        typeof proposition !== 'string' ||
        typeof status !== 'string'
      ) {
        throw new TypeError(`${path}.expect.kar fields must be strings.`);
      }
      expect.kar = { template, proposition, status };
    }
  }
  return { id, documents, ...(expect !== undefined ? { expect } : {}) };
}

export function testDomainFixtures(
  pack: DomainPackV1,
  fixtures: readonly DomainFixture[]
): DomainTestReport {
  if (!isPlainRecord(pack)) {
    throw new TypeError('Domain pack must be a plain object.');
  }
  const packId = readOwnField(pack as unknown as Record<string, unknown>, 'id');
  const rawRules = readDenseArray(
    readOwnField(pack as unknown as Record<string, unknown>, 'rules'),
    'pack.rules'
  );
  if (typeof packId !== 'string' || packId.length === 0) {
    throw new TypeError('Domain pack id must be a non-empty string.');
  }
  const ruleIds = rawRules.map((rule, i) => {
    if (!isPlainRecord(rule))
      throw new TypeError(`pack.rules[${i}] must be a plain object.`);
    const rid = readOwnField(rule, 'id');
    if (typeof rid !== 'string')
      throw new TypeError(`pack.rules[${i}].id must be a string.`);
    return rid;
  });
  const snappedFixtures = readDenseArray(fixtures, 'fixtures').map(
    (fixture, index) => snapshotFixture(fixture, index)
  );
  const matched = new Set<string>();
  let proposalCount = 0;
  let diagnosticCount = 0;
  const results: DomainTestReport['fixtures'] = [];
  for (const fixture of snappedFixtures) {
    const image = createKnowledgeImageV5({
      actor: `ceg-domain-${packId}`,
      sequence: 1,
      objects: [...fixture.documents]
        .sort((left, right) => compareText(left.source, right.source))
        .map((document) => ({
          kind: 'chunk' as const,
          bytes: encoder.encode(document.text),
          meta: { ...(document.meta ?? {}), source: document.source },
        })),
    });
    const ran = runRuleProducer({ pack, image: image.bytes });
    if (!ran.ok) {
      results.push({
        id: fixture.id,
        ok: false,
        message: ran.diagnostics.map((item) => item.code).join(','),
      });
      continue;
    }
    proposalCount += ran.run.proposals.length;
    diagnosticCount += ran.run.diagnostics.length;
    for (const observation of ran.run.observations) {
      if (observation.ruleId) matched.add(observation.ruleId);
    }
    const problems = checkFixture(pack, fixture, ran.run, image.bytes);
    results.push({
      id: fixture.id,
      ok: problems.length === 0,
      message: problems.join('; ') || 'pass',
    });
  }
  const unmatchedRules = ruleIds
    .filter((id) => !matched.has(id))
    .sort(compareText);
  return {
    ok: results.every((result) => result.ok),
    domainPackRoot: domainPackRoot(pack),
    rules: ruleIds.length,
    matchedRules: [...matched].sort(compareText),
    unmatchedRules,
    proposalCount,
    diagnosticCount,
    fixtures: results,
  };
}

export function renderDomainTest(report: DomainTestReport): string {
  if (!isPlainRecord(report)) {
    throw new TypeError('Domain test report must be a plain object.');
  }
  const rec = report as unknown as Record<string, unknown>;
  const ok = readOwnField(rec, 'ok');
  const root = readOwnField(rec, 'domainPackRoot');
  const rules = readOwnField(rec, 'rules');
  const matchedRules = readStringArray(
    readOwnField(rec, 'matchedRules'),
    'report.matchedRules'
  );
  const unmatchedRules = readStringArray(
    readOwnField(rec, 'unmatchedRules'),
    'report.unmatchedRules'
  );
  const proposalCount = readOwnField(rec, 'proposalCount');
  const diagnosticCount = readOwnField(rec, 'diagnosticCount');
  const fixtures = readDenseArray(
    readOwnField(rec, 'fixtures'),
    'report.fixtures'
  );
  if (
    typeof ok !== 'boolean' ||
    typeof root !== 'string' ||
    typeof rules !== 'number' ||
    !Number.isFinite(rules) ||
    Object.is(rules, -0) ||
    typeof proposalCount !== 'number' ||
    !Number.isFinite(proposalCount) ||
    Object.is(proposalCount, -0) ||
    typeof diagnosticCount !== 'number' ||
    !Number.isFinite(diagnosticCount) ||
    Object.is(diagnosticCount, -0)
  ) {
    throw new TypeError('Domain test report fields are invalid.');
  }
  const lines = [
    ok ? 'CEG DOMAIN PASS' : 'CEG DOMAIN FAIL',
    `root             ${root}`,
    `rules            ${rules}`,
    `rules matched    ${matchedRules.length}`,
    `rules unmatched  ${unmatchedRules.join(', ') || '(none)'}`,
    `proposals        ${proposalCount}`,
    `diagnostics      ${diagnosticCount}`,
  ];
  for (let i = 0; i < fixtures.length; i += 1) {
    const fixture = fixtures[i];
    if (!isPlainRecord(fixture)) {
      throw new TypeError(`report.fixtures[${i}] must be a plain object.`);
    }
    const fOk = readOwnField(fixture, 'ok');
    const fId = readOwnField(fixture, 'id');
    const fMsg = readOwnField(fixture, 'message');
    if (
      typeof fOk !== 'boolean' ||
      typeof fId !== 'string' ||
      typeof fMsg !== 'string'
    ) {
      throw new TypeError(`report.fixtures[${i}] fields are invalid.`);
    }
    lines.push(`${fOk ? 'pass' : 'fail'}  ${fId}  ${fMsg}`);
  }
  return lines.join('\n');
}

function checkFixture(
  pack: DomainPackV1,
  fixture: DomainFixture,
  run: {
    fragment: {
      concepts: Record<string, unknown>;
      relations: Array<{ from: string; type: string; to: string }>;
      bindings: Array<{
        concept: string;
        evidence: string;
        requirements: string[];
        authority?: number;
        validFrom?: string;
        validUntil?: string;
      }>;
    };
    diagnostics: CegDiagnostic[];
  },
  image: Uint8Array
): string[] {
  const expect = fixture.expect ?? {};
  const problems: string[] = [];
  if (expect.concepts) {
    const actualList = Object.keys(run.fragment.concepts).sort(compareText);
    const wantedList = [...expect.concepts].sort(compareText);
    if (!stringArraysEqual(actualList, wantedList)) {
      problems.push(`concepts ${actualList.join(',')}`);
    }
  }
  if (expect.relations) {
    const actualList = run.fragment.relations
      .map(relationKey)
      .sort(compareText);
    const wantedList = expect.relations.map(relationKey).sort(compareText);
    if (!stringArraysEqual(actualList, wantedList)) {
      problems.push(`relations ${actualList.join('|')}`);
    }
  }
  if (expect.bindings) {
    const catalog = openEvidenceCatalog(image);
    if (!catalog.ok) return [...problems, 'catalog'];
    const bySource = new Map<string, string>();
    const ambiguousSources = new Set<string>();
    for (const object of catalog.catalog.objects) {
      if (!object.source) continue;
      if (bySource.has(object.source)) ambiguousSources.add(object.source);
      else bySource.set(object.source, object.id);
    }
    let bindingSourceProblem = false;
    for (const binding of expect.bindings) {
      if (ambiguousSources.has(binding.source)) {
        problems.push(`ambiguous binding source ${binding.source}`);
        bindingSourceProblem = true;
      } else if (!bySource.has(binding.source)) {
        problems.push(`unknown binding source ${binding.source}`);
        bindingSourceProblem = true;
      }
    }
    if (!bindingSourceProblem) {
      const actualList = run.fragment.bindings
        .map((binding) => bindingKey(binding, binding.evidence))
        .sort(compareText);
      const wantedList = expect.bindings
        .map((binding) =>
          bindingKey(
            {
              concept: binding.concept,
              requirements: binding.requirements,
              authority: binding.authority,
              validFrom: binding.validFrom,
              validUntil: binding.validUntil,
            },
            bySource.get(binding.source) ?? ''
          )
        )
        .sort(compareText);
      if (!stringArraysEqual(actualList, wantedList)) {
        problems.push(`bindings ${actualList.join('|')}`);
      }
    }
  }
  if (expect.diagnosticCodes) {
    const actualList = run.diagnostics
      .map((item) => item.code)
      .sort(compareText);
    const wantedList = [...expect.diagnosticCodes].sort(compareText);
    if (!stringArraysEqual(actualList, wantedList)) {
      problems.push(`diagnostics ${actualList.join(',')}`);
    }
  }
  if (expect.kar) {
    const template = instantiatePlanTemplate(pack, expect.kar.template);
    if (!template.ok) return [...problems, 'plan'];
    const compiled = compileCegSource({ source: run.fragment as never, image });
    if (!compiled.ok)
      return [
        ...problems,
        compiled.diagnostics.map((item) => item.code).join(',') || 'compile',
      ];
    const session = createKarSession({ image, graph: compiled.sidecar });
    const result = evaluateKar(session, {
      proposition: expect.kar.proposition,
      plan: template.plan,
    });
    if (result.status !== expect.kar.status)
      problems.push(`kar ${result.status}`);
  }
  return problems;
}

function relationKey(relation: {
  from: string;
  type: string;
  to: string;
}): string {
  return JSON.stringify([relation.from, relation.type, relation.to]);
}

function bindingKey(
  binding: {
    concept: string;
    requirements: string[];
    authority?: number;
    validFrom?: string;
    validUntil?: string;
  },
  evidence: string
): string {
  return JSON.stringify([
    binding.concept,
    evidence,
    [...binding.requirements].sort(compareText),
    binding.authority ?? null,
    binding.validFrom ?? null,
    binding.validUntil ?? null,
  ]);
}

export function domainFixtureDiagnostic(message: string): CegDiagnostic {
  return diagnostic('error', 'CEG_DOMAIN_FIXTURE', 'fixtures', message);
}
