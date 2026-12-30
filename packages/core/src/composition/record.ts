import { parsePackV4 } from '../pack.v4.js';
import {
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
} from '../knowledge_image_v5.js';
import {
  AVAILABILITIES,
  COMPOSITION_FORMAT,
  COMPOSITION_MAX_DEPTH,
  COMPOSITION_MAX_FILES,
  COMPOSITION_MAX_MEMBERS,
  COMPOSITION_RECORD_DOMAIN,
  FILE_SET_DOMAIN,
  MEMBER_KINDS,
  ROLE_FOR_KIND,
} from './constants.js';
import {
  asBytes as codecSnapshotBytes,
  compareUtf16,
  exactKeys,
  fileSha256,
  isDigest,
  isRecord,
  requireDigest,
  requireToken,
  rooted,
  validRelativePath,
} from './codec.js';
import { CompositionError, type CompositionCode } from './errors.js';
import { parseExcerpt, verifyBoundedExcerpt } from './excerpt.js';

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

const TYPED_ARRAY_PROTO = GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_COPY_WITHIN = (
  TYPED_ARRAY_PROTO as { copyWithin?: Function } | null
)?.copyWithin;
const TYPED_ARRAY_TAG_GETTER = getGetter(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag as unknown as string
);

function snapshotBytes(value: unknown, path: string): Uint8Array {
  if (!value || typeof value !== 'object') {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `${path} must be bytes.`,
      path
    );
  }
  try {
    if (
      TYPED_ARRAY_TAG_GETTER &&
      REFLECT_APPLY(TYPED_ARRAY_TAG_GETTER, value, []) !== 'Uint8Array'
    ) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        `${path} must be bytes.`,
        path
      );
    }
    if (typeof TYPED_ARRAY_COPY_WITHIN === 'function') {
      // O(1) ValidateTypedArray check rejects detached and shrunk OOB ResizableArrayBuffer views.
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    }
  } catch (error) {
    if (isCompositionError(error)) throw error;
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `${path} must be bytes.`,
      path,
      error
    );
  }
  return codecSnapshotBytes(value, path);
}

function own(value: object, key: string | number | symbol): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function ownField(value: object, key: string | number): unknown {
  const desc = GET_OWN_PROPERTY_DESCRIPTOR(value, key);
  if (!desc) return undefined;
  if (HAS_OWN.call(desc, 'value')) return desc.value;
  if (typeof desc.get === 'function') {
    return REFLECT_APPLY(desc.get, value, []);
  }
  return undefined;
}

function isCompositionError(error: unknown): error is CompositionError {
  try {
    return error instanceof CompositionError;
  } catch {
    return false;
  }
}

// String() throws for a null-prototype object; keep the intended error.
function describeValue(value: unknown): string {
  try {
    return String(value);
  } catch {
    return '[unprintable]';
  }
}

function safeCompositionMessage(error: unknown, fallback: string): string {
  try {
    let raw: string;
    if (error instanceof Error) {
      raw = typeof error.message === 'string' ? error.message : '';
    } else {
      raw = describeValue(error);
    }
    const cleaned = raw.replace(/\0/g, '').trim();
    return cleaned.length > 0 ? cleaned : fallback;
  } catch {
    return fallback;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (!isRecord(value)) return false;
    if (own(value, Symbol.toStringTag)) return false;
    if (REFLECT_APPLY(OBJECT_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

type CachedEntry = { present: boolean; value: unknown };

type CachedMap = {
  source: Record<string, unknown>;
  entries: Record<string, CachedEntry>;
  byteSnapshots: Record<string, Uint8Array>;
};

function createCachedMap(source: Record<string, unknown>): CachedMap {
  return {
    source,
    entries: Object.create(null),
    byteSnapshots: Object.create(null),
  };
}

function readCachedEntry(map: CachedMap, key: string): CachedEntry {
  if (own(map.entries, key)) {
    return map.entries[key];
  }
  const desc = GET_OWN_PROPERTY_DESCRIPTOR(map.source, key);
  const entry: CachedEntry = !desc
    ? { present: false, value: undefined }
    : HAS_OWN.call(desc, 'value')
      ? { present: true, value: desc.value }
      : typeof desc.get === 'function'
        ? { present: true, value: REFLECT_APPLY(desc.get, map.source, []) }
        : { present: true, value: undefined };
  map.entries[key] = entry;
  return entry;
}

function readCachedBytes(
  map: CachedMap,
  key: string,
  path: string
): Uint8Array | undefined {
  if (own(map.byteSnapshots, key)) {
    return map.byteSnapshots[key].slice();
  }
  const entry = readCachedEntry(map, key);
  if (!entry.present) return undefined;
  const copy = snapshotBytes(entry.value, path);
  map.byteSnapshots[key] = copy;
  return copy.slice();
}

type VerifyContext = {
  options: CompositionVerifyOptions;
  members?: CachedMap;
  memberMaterials: Record<string, CachedMap>;
  nested?: CachedMap;
};

function getMemberMaterial(
  context: VerifyContext,
  alias: string,
  raw: unknown
): CachedMap {
  if (own(context.memberMaterials, alias)) {
    return context.memberMaterials[alias];
  }
  if (!isPlainObject(raw)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `Material for ${alias} must be an object.`,
      alias
    );
  }
  const cache = createCachedMap(raw);
  context.memberMaterials[alias] = cache;
  return cache;
}

function toOwnedArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function readArrayLengthSafe(
  arr: unknown[],
  path: string,
  code: CompositionCode
): unknown {
  try {
    return arr.length;
  } catch (error) {
    throw new CompositionError(code, `${path} must be an array.`, path, error);
  }
}

function hasOwnIndexSafe(
  arr: unknown[],
  index: number,
  path: string,
  code: CompositionCode
): boolean {
  try {
    return own(arr, index);
  } catch (error) {
    throw new CompositionError(code, `${path} must be an array.`, path, error);
  }
}

function requireDenseArray(
  value: unknown,
  path: string,
  code: CompositionCode = 'COMPOSITION_INVALID',
  maxLength?: number
): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch (error) {
    throw new CompositionError(code, `${path} must be an array.`, path, error);
  }
  if (!isArr) {
    throw new CompositionError(code, `${path} must be an array.`, path);
  }
  const arr = value as unknown[];
  const length = readArrayLengthSafe(arr, path, code);
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    Object.is(length, -0)
  ) {
    throw new CompositionError(
      code,
      `${path} must have a valid non-negative integer length.`,
      path
    );
  }
  if (maxLength !== undefined && length > maxLength) {
    throw new CompositionError(
      code,
      `${path} exceeds maximum length of ${maxLength}.`,
      path
    );
  }
  if (length > 0) {
    if (
      !hasOwnIndexSafe(arr, 0, path, code) ||
      !hasOwnIndexSafe(arr, length - 1, path, code)
    ) {
      throw new CompositionError(code, `${path} must not be sparse.`, path);
    }
    if (length > 2) {
      let namesLen = 0;
      try {
        namesLen = GET_OWN_PROPERTY_NAMES(arr).length;
      } catch (error) {
        throw new CompositionError(
          code,
          `${path} must be an array.`,
          path,
          error
        );
      }
      if (namesLen - 1 < length) {
        throw new CompositionError(code, `${path} must not be sparse.`, path);
      }
    }
  }
  const items: unknown[] = [];
  for (let i = 0; i < length; i += 1) {
    if (!Object.is(readArrayLengthSafe(arr, path, code), length)) {
      throw new CompositionError(
        code,
        `${path} mutated during traversal.`,
        path
      );
    }
    if (!hasOwnIndexSafe(arr, i, path, code)) {
      throw new CompositionError(code, `${path} must not be sparse.`, path);
    }
    let item: unknown;
    try {
      item = arr[i];
    } catch (error) {
      throw new CompositionError(
        code,
        `${path} could not be read.`,
        path,
        error
      );
    }
    if (!Object.is(readArrayLengthSafe(arr, path, code), length)) {
      throw new CompositionError(
        code,
        `${path} mutated during traversal.`,
        path
      );
    }
    items.push(item);
  }
  if (!Object.is(readArrayLengthSafe(arr, path, code), length)) {
    throw new CompositionError(code, `${path} mutated during traversal.`, path);
  }
  return items;
}

export type MemberKind = (typeof MEMBER_KINDS)[number];
export type Availability = 'material' | 'digest';
export type CompositionRole = (typeof ROLE_FOR_KIND)[MemberKind];

export type CompositionHost =
  | { kind: 'none' }
  | {
      kind: 'v5-image';
      stateRoot: Digest;
      objectRoot: Digest;
      commitDigest: Digest;
      knowledgeRoot?: Digest;
    };

export type PolicyEntry = { alias: string; kind: MemberKind };

export type CompositionPolicy = {
  default: 'allow' | 'deny';
  allow: PolicyEntry[];
  deny: PolicyEntry[];
};

type MemberBase = { alias: string; kind: MemberKind; role: CompositionRole };

export type V5Member = MemberBase & {
  kind: 'v5-image';
  role: 'dependency';
  stateRoot: Digest;
  objectRoot: Digest;
  commitDigest: Digest;
  sha256: Digest;
  knowledgeRoot?: Digest;
};

export type V4Member = MemberBase & {
  kind: 'v4-pack';
  role: 'dependency';
  packDigest: Digest;
  manifestDigest: Digest;
  sha256: Digest;
};

export type KarMember = MemberBase & {
  kind: 'kar-sidecar';
  role: 'evidence';
  bindsTo: string;
  semanticRoot: Digest;
  knowledgeRoot: Digest;
  sha256: Digest;
};

export type DomainMember = MemberBase & {
  kind: 'domain-pack';
  role: 'vocabulary';
  id: string;
  version: string;
  root: Digest;
  filesRoot: Digest;
};

export type ExcerptMember = MemberBase & {
  kind: 'excerpt';
  role: 'excerpt';
  excerptRoot: Digest;
  parentStateRoot: Digest;
  parentObjectRoot: Digest;
  parentCommitDigest: Digest;
  inclusion: 'included' | 'digest-bound';
};

export type NestedMember = MemberBase & {
  kind: 'composition';
  role: 'nested';
  compositionRoot: Digest;
};

export type CompositionMember =
  V5Member | V4Member | KarMember | DomainMember | ExcerptMember | NestedMember;

export type CompositionRecord = {
  format: typeof COMPOSITION_FORMAT;
  version: 1;
  compositionRoot: Digest;
  host: CompositionHost;
  availability: Availability;
  policy: CompositionPolicy;
  members: CompositionMember[];
};

export type DomainPackIdentity = { id: string; version: string; root: Digest };

export type KarBinding = {
  knowledgeRoot: Digest;
  semanticRoot: Digest;
  stateRoot: Digest;
  objectRoot: Digest;
  commitDigest: Digest;
};

export type MemberMaterial =
  | { bytes: Uint8Array }
  | { files: { path: string; bytes: Uint8Array }[] }
  | {
      record: CompositionRecord;
      members?: Record<string, MemberMaterial>;
      hostBytes?: Uint8Array;
    }
  /** Never verifies an excerpt member; supply `{ excerpt, parentBytes }` instead. */
  | { excerptRoot: Digest; parentBytes?: Uint8Array }
  | { excerpt: unknown; parentBytes?: Uint8Array };

export type CompositionCreateInput = {
  host?: CompositionHostInput;
  members: CompositionMemberInput[];
  availability?: Availability;
  policy?: CompositionPolicyInput;
  domainPackRoot?: (
    files: { path: string; bytes: Uint8Array }[]
  ) => DomainPackIdentity | null;
  karBinder?: (image: Uint8Array, graph: Uint8Array) => KarBinding;
};

export type CompositionHostInput =
  | { kind: 'none' }
  | {
      kind?: 'v5-image';
      bytes?: Uint8Array;
      stateRoot?: Digest;
      objectRoot?: Digest;
      commitDigest?: Digest;
      knowledgeRoot?: Digest;
    };

export type CompositionPolicyInput = {
  default?: 'allow' | 'deny';
  allow?: PolicyEntry[];
  deny?: PolicyEntry[];
};

export type CompositionMemberInput = {
  alias: string;
  kind: MemberKind;
  role?: CompositionRole;
  bytes?: Uint8Array;
  files?: { path: string; bytes: Uint8Array }[];
  stateRoot?: Digest;
  objectRoot?: Digest;
  commitDigest?: Digest;
  sha256?: Digest;
  knowledgeRoot?: Digest;
  packDigest?: Digest;
  manifestDigest?: Digest;
  bindsTo?: string;
  semanticRoot?: Digest;
  id?: string;
  version?: string;
  root?: Digest;
  filesRoot?: Digest;
  excerptRoot?: Digest;
  parentStateRoot?: Digest;
  parentObjectRoot?: Digest;
  parentCommitDigest?: Digest;
  inclusion?: 'included' | 'digest-bound';
  compositionRoot?: Digest;
  record?: CompositionRecord;
};

export type CompositionVerifyOptions = {
  hostBytes?: Uint8Array;
  members?: Record<string, MemberMaterial>;
  requireMaterial?: boolean;
  domainPackRoot?: (
    files: { path: string; bytes: Uint8Array }[]
  ) => DomainPackIdentity | null;
  karBinder?: (image: Uint8Array, graph: Uint8Array) => KarBinding;
  nested?: Record<
    string,
    {
      record: CompositionRecord;
      members?: Record<string, MemberMaterial>;
      hostBytes?: Uint8Array;
    }
  >;
};

export type CompositionMemberStatus = {
  alias: string;
  status: 'material' | 'digest-bound';
};

export type CompositionVerification =
  | {
      ok: true;
      compositionRoot: Digest;
      availability: Availability;
      members: CompositionMemberStatus[];
    }
  | { ok: false; code: CompositionError['code']; path?: string };

export function compositionFileSetRoot(
  files: { path: string; sha256: Digest }[]
): Digest {
  const items = requireDenseArray(files, 'files');
  if (items.length > COMPOSITION_MAX_FILES) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `files accepts at most ${COMPOSITION_MAX_FILES} entries.`,
      'files'
    );
  }
  const seen = new Set<string>();
  const rows = items.map((file, index) => {
    if (!isPlainObject(file)) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        `files[${index}] must be an object.`,
        'files'
      );
    }
    const filePath = ownField(file, 'path');
    if (!validRelativePath(filePath)) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        `files[${index}].path is invalid.`,
        'files'
      );
    }
    if (seen.has(filePath)) {
      throw new CompositionError(
        'COMPOSITION_DUPLICATE',
        `files repeats ${filePath}.`,
        'files'
      );
    }
    seen.add(filePath);
    return {
      path: filePath,
      sha256: requireDigest(ownField(file, 'sha256'), `files[${index}].sha256`),
    };
  });
  rows.sort((left, right) => compareUtf16(left.path, right.path));
  return rooted(FILE_SET_DOMAIN, rows as unknown as CborValue);
}

export function createCompositionRecord(input: CompositionCreateInput): {
  record: CompositionRecord;
  compositionRoot: Digest;
} {
  if (!isPlainObject(input)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composition input must be an object.'
    );
  }
  const rawAvailability = ownField(input, 'availability');
  const availability = (
    rawAvailability === undefined ? 'material' : rawAvailability
  ) as Availability;
  if (
    typeof availability !== 'string' ||
    !AVAILABILITIES.includes(availability)
  ) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'availability must be material or digest.',
      'availability'
    );
  }
  const rawMembers = requireDenseArray(
    ownField(input, 'members'),
    'members',
    'COMPOSITION_INVALID',
    COMPOSITION_MAX_MEMBERS
  );
  if (rawMembers.length === 0) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'A composition needs at least one member.',
      'members'
    );
  }
  const rawHost = ownField(input, 'host');
  const rawPolicy = ownField(input, 'policy');
  const rawDomainPackRoot = ownField(input, 'domainPackRoot');
  const rawKarBinder = ownField(input, 'karBinder');
  if (
    rawDomainPackRoot !== undefined &&
    typeof rawDomainPackRoot !== 'function'
  ) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'domainPackRoot must be a function.',
      'domainPackRoot'
    );
  }
  if (rawKarBinder !== undefined && typeof rawKarBinder !== 'function') {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'karBinder must be a function.',
      'karBinder'
    );
  }
  const { host, hostBytes } = normalizeHost(rawHost, availability);
  const memberSnapshots: Record<string, unknown>[] = rawMembers.map(
    (entry, index) => {
      if (!isPlainObject(entry)) {
        throw new CompositionError(
          'COMPOSITION_INVALID',
          `members[${index}] must be an object.`,
          'members'
        );
      }
      const copy: Record<string, unknown> = Object.create(null);
      let keys: string[];
      try {
        keys = Object.keys(entry);
      } catch (error) {
        throw new CompositionError(
          'COMPOSITION_INVALID',
          `members[${index}] could not be enumerated.`,
          'members',
          error
        );
      }
      for (const key of keys) {
        try {
          copy[key] = ownField(entry, key);
        } catch (error) {
          if (isCompositionError(error)) throw error;
          throw new CompositionError(
            'COMPOSITION_INVALID',
            `members[${index}].${key} could not be read.`,
            'members',
            error
          );
        }
      }
      return copy;
    }
  );
  // Snapshot all v5-image bytes before member callbacks execute so a callback
  // mutating a caller's backing buffer cannot desynchronize a kar-sidecar from
  // its bound sibling v5-image member.
  for (let index = 0; index < memberSnapshots.length; index += 1) {
    const snapshot = memberSnapshots[index];
    if (ownField(snapshot, 'kind') === 'v5-image' && own(snapshot, 'bytes')) {
      const rawBytes = ownField(snapshot, 'bytes');
      if (rawBytes !== undefined) {
        const rawAlias = ownField(snapshot, 'alias');
        const path =
          typeof rawAlias === 'string' && rawAlias.length > 0
            ? rawAlias
            : `members[${index}]`;
        snapshot.bytes = snapshotBytes(rawBytes, path);
      }
    }
  }
  const context: CreateContext = {
    members: memberSnapshots,
    domainPackRoot:
      rawDomainPackRoot as CompositionCreateInput['domainPackRoot'],
    karBinder: rawKarBinder as CompositionCreateInput['karBinder'],
  };
  const members = memberSnapshots
    .map((member) =>
      normalizeMember(member, availability, host, context, hostBytes)
    )
    .sort((left, right) => compareUtf16(left.alias, right.alias));
  rejectDuplicates(host, members);
  const policy = normalizePolicy(rawPolicy, members);
  const record = finish({ host, availability, policy, members });
  return { record, compositionRoot: record.compositionRoot };
}

type CreateContext = {
  members: Record<string, unknown>[];
  domainPackRoot?: CompositionCreateInput['domainPackRoot'];
  karBinder?: CompositionCreateInput['karBinder'];
};

export function verifyCompositionRecord(
  record: unknown,
  options: CompositionVerifyOptions = {}
): CompositionVerification {
  try {
    const parsed = parseCompositionRecord(record);
    const recomputed = compositionRootOf(parsed);
    if (recomputed !== parsed.compositionRoot) {
      return {
        ok: false,
        code: 'COMPOSITION_ROOT_MISMATCH',
        path: 'compositionRoot',
      };
    }
    const normalizedOptions = normalizeVerifyOptions(options);
    const context: VerifyContext = {
      options: normalizedOptions,
      members: normalizedOptions.members
        ? createCachedMap(normalizedOptions.members)
        : undefined,
      memberMaterials: Object.create(null),
      nested: normalizedOptions.nested
        ? createCachedMap(normalizedOptions.nested)
        : undefined,
    };
    const statuses = walk(
      parsed,
      [],
      new Set(),
      context,
      normalizedOptions.requireMaterial === true ||
        parsed.availability === 'material'
    );
    return {
      ok: true,
      compositionRoot: parsed.compositionRoot,
      availability: parsed.availability,
      members: statuses,
    };
  } catch (error) {
    if (isCompositionError(error)) {
      let errCode: CompositionCode = 'COMPOSITION_INVALID';
      let errPath: string | undefined;
      try {
        errCode = error.code;
        errPath =
          typeof error.path === 'string' && error.path.length > 0
            ? error.path
            : undefined;
      } catch {
        // Fallback to COMPOSITION_INVALID if error fields throw.
      }
      return {
        ok: false,
        code: errCode,
        ...(errPath ? { path: errPath } : {}),
      };
    }
    return { ok: false, code: 'COMPOSITION_INVALID' };
  }
}

function normalizeVerifyOptions(options: unknown): CompositionVerifyOptions {
  if (options === undefined) return {};
  if (!isPlainObject(options)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Verification options must be an object.'
    );
  }
  const rawRequireMaterial = ownField(options, 'requireMaterial');
  if (
    rawRequireMaterial !== undefined &&
    typeof rawRequireMaterial !== 'boolean'
  ) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'requireMaterial must be a boolean.'
    );
  }
  const rawHostBytes = ownField(options, 'hostBytes');
  const rawMembers = ownField(options, 'members');
  if (rawMembers !== undefined && !isPlainObject(rawMembers)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'options.members must be an object.',
      'members'
    );
  }
  const rawNested = ownField(options, 'nested');
  if (rawNested !== undefined && !isPlainObject(rawNested)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'options.nested must be an object.',
      'nested'
    );
  }
  const rawDomainPackRoot = ownField(options, 'domainPackRoot');
  if (
    rawDomainPackRoot !== undefined &&
    typeof rawDomainPackRoot !== 'function'
  ) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'options.domainPackRoot must be a function.'
    );
  }
  const rawKarBinder = ownField(options, 'karBinder');
  if (rawKarBinder !== undefined && typeof rawKarBinder !== 'function') {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'options.karBinder must be a function.'
    );
  }
  return {
    ...(rawHostBytes !== undefined
      ? { hostBytes: snapshotBytes(rawHostBytes, 'host') }
      : {}),
    ...(rawMembers !== undefined
      ? { members: rawMembers as Record<string, MemberMaterial> }
      : {}),
    ...(rawRequireMaterial !== undefined
      ? { requireMaterial: rawRequireMaterial }
      : {}),
    ...(rawDomainPackRoot !== undefined
      ? {
          domainPackRoot:
            rawDomainPackRoot as CompositionVerifyOptions['domainPackRoot'],
        }
      : {}),
    ...(rawKarBinder !== undefined
      ? { karBinder: rawKarBinder as CompositionVerifyOptions['karBinder'] }
      : {}),
    ...(rawNested !== undefined
      ? { nested: rawNested as CompositionVerifyOptions['nested'] }
      : {}),
  };
}

export function assertCompositionRoot(value: unknown): CompositionRecord {
  const record = parseCompositionRecord(value);
  if (compositionRootOf(record) !== record.compositionRoot) {
    throw new CompositionError(
      'COMPOSITION_ROOT_MISMATCH',
      'compositionRoot does not match the record.',
      'compositionRoot'
    );
  }
  return record;
}

export function parseCompositionRecord(value: unknown): CompositionRecord {
  if (!isPlainObject(value))
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composition record must be an object.'
    );
  exactKeys(
    value,
    [
      'format',
      'version',
      'compositionRoot',
      'host',
      'availability',
      'policy',
      'members',
    ],
    'record'
  );
  const format = ownField(value, 'format');
  const version = ownField(value, 'version');
  if (format !== COMPOSITION_FORMAT || version !== 1) {
    throw new CompositionError(
      'COMPOSITION_UNSUPPORTED',
      'Unsupported composition record format.',
      'format'
    );
  }
  const availability = ownField(value, 'availability');
  if (
    typeof availability !== 'string' ||
    !AVAILABILITIES.includes(availability as Availability)
  ) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'availability must be material or digest.',
      'availability'
    );
  }
  const host = parseHost(ownField(value, 'host'));
  const members = parseMembers(ownField(value, 'members'));
  const policy = parsePolicy(ownField(value, 'policy'), members);
  rejectDuplicates(host, members);
  const record: CompositionRecord = {
    format: COMPOSITION_FORMAT,
    version: 1,
    compositionRoot: requireDigest(
      ownField(value, 'compositionRoot'),
      'compositionRoot'
    ),
    host,
    availability: availability as Availability,
    policy,
    members,
  };
  return record;
}

function finish(
  parts: Omit<CompositionRecord, 'format' | 'version' | 'compositionRoot'>
): CompositionRecord {
  const body = recordBody(
    parts.host,
    parts.availability,
    parts.policy,
    parts.members
  );
  return {
    format: COMPOSITION_FORMAT,
    version: 1,
    compositionRoot: rooted(COMPOSITION_RECORD_DOMAIN, body),
    ...parts,
  };
}

function recordBody(
  host: CompositionHost,
  availability: Availability,
  policy: CompositionPolicy,
  members: CompositionMember[]
): CborValue {
  return {
    version: 1,
    format: COMPOSITION_FORMAT,
    host: hostBody(host),
    availability,
    policy: {
      default: policy.default,
      allow: policy.allow.map((entry) => ({
        alias: entry.alias,
        kind: entry.kind,
      })),
      deny: policy.deny.map((entry) => ({
        alias: entry.alias,
        kind: entry.kind,
      })),
    },
    members: members.map(memberBody),
  } as unknown as CborValue;
}

function compositionRootOf(record: CompositionRecord): Digest {
  return rooted(
    COMPOSITION_RECORD_DOMAIN,
    recordBody(record.host, record.availability, record.policy, record.members)
  );
}

function hostBody(host: CompositionHost): CborValue {
  if (host.kind === 'none') return { kind: 'none' };
  const body: Record<string, string> = {
    kind: 'v5-image',
    stateRoot: host.stateRoot,
    objectRoot: host.objectRoot,
    commitDigest: host.commitDigest,
  };
  if (host.knowledgeRoot) body.knowledgeRoot = host.knowledgeRoot;
  return body as unknown as CborValue;
}

function memberBody(member: CompositionMember): CborValue {
  const common = { alias: member.alias, kind: member.kind, role: member.role };
  if (member.kind === 'v5-image') {
    const body: Record<string, string> = {
      ...common,
      stateRoot: member.stateRoot,
      objectRoot: member.objectRoot,
      commitDigest: member.commitDigest,
      sha256: member.sha256,
    };
    if (member.knowledgeRoot) body.knowledgeRoot = member.knowledgeRoot;
    return body as unknown as CborValue;
  }
  if (member.kind === 'v4-pack') {
    return {
      ...common,
      packDigest: member.packDigest,
      manifestDigest: member.manifestDigest,
      sha256: member.sha256,
    } as unknown as CborValue;
  }
  if (member.kind === 'kar-sidecar') {
    return {
      ...common,
      bindsTo: member.bindsTo,
      semanticRoot: member.semanticRoot,
      knowledgeRoot: member.knowledgeRoot,
      sha256: member.sha256,
    } as unknown as CborValue;
  }
  if (member.kind === 'domain-pack') {
    return {
      ...common,
      id: member.id,
      version: member.version,
      root: member.root,
      filesRoot: member.filesRoot,
    } as unknown as CborValue;
  }
  if (member.kind === 'excerpt') {
    return {
      ...common,
      excerptRoot: member.excerptRoot,
      parentStateRoot: member.parentStateRoot,
      parentObjectRoot: member.parentObjectRoot,
      parentCommitDigest: member.parentCommitDigest,
      inclusion: member.inclusion,
    } as unknown as CborValue;
  }
  return {
    ...common,
    compositionRoot: member.compositionRoot,
  } as unknown as CborValue;
}

function normalizeHost(
  input: unknown,
  availability: Availability
): { host: CompositionHost; hostBytes?: Uint8Array } {
  if (input === undefined) return { host: { kind: 'none' } };
  if (!isPlainObject(input)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Host must be an object.',
      'host'
    );
  }
  const kind = ownField(input, 'kind');
  if (kind === 'none') {
    exactKeys(input, ['kind'], 'host');
    return { host: { kind: 'none' } };
  }
  if (kind !== undefined && kind !== 'v5-image') {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Host kind must be none or v5-image.',
      'host.kind'
    );
  }
  const rawBytes = ownField(input, 'bytes');
  const rawKnowledgeRoot = ownField(input, 'knowledgeRoot');
  const rawStateRoot = ownField(input, 'stateRoot');
  const rawObjectRoot = ownField(input, 'objectRoot');
  const rawCommitDigest = ownField(input, 'commitDigest');
  if (rawBytes !== undefined) {
    const bytes = snapshotBytes(rawBytes, 'host');
    const image = mountImage(bytes, 'host');
    const host: CompositionHost = {
      kind: 'v5-image',
      stateRoot: image.stateRoot,
      objectRoot: image.commit.objectRoot,
      commitDigest: image.commitDigest,
    };
    if (rawKnowledgeRoot !== undefined)
      host.knowledgeRoot = requireDigest(
        rawKnowledgeRoot,
        'host.knowledgeRoot'
      );
    agree(host.stateRoot, rawStateRoot, 'host.stateRoot');
    agree(host.objectRoot, rawObjectRoot, 'host.objectRoot');
    agree(host.commitDigest, rawCommitDigest, 'host.commitDigest');
    return { host, hostBytes: bytes };
  }
  if (availability === 'material')
    throw new CompositionError(
      'COMPOSITION_MEMBER_MISSING',
      'Material composition is missing the host image.',
      'host'
    );
  const host: CompositionHost = {
    kind: 'v5-image',
    stateRoot: requireDigest(rawStateRoot, 'host.stateRoot'),
    objectRoot: requireDigest(rawObjectRoot, 'host.objectRoot'),
    commitDigest: requireDigest(rawCommitDigest, 'host.commitDigest'),
  };
  if (rawKnowledgeRoot !== undefined)
    host.knowledgeRoot = requireDigest(rawKnowledgeRoot, 'host.knowledgeRoot');
  return { host };
}

function normalizeMember(
  input: Record<string, unknown>,
  availability: Availability,
  host: CompositionHost,
  context: CreateContext,
  hostBytes: Uint8Array | undefined
): CompositionMember {
  const alias = requireToken(ownField(input, 'alias'), 'members.alias', 'host');
  const kind = ownField(input, 'kind');
  if (typeof kind !== 'string' || !MEMBER_KINDS.includes(kind as MemberKind)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `Unknown member kind ${describeValue(kind)}.`,
      alias
    );
  }
  const typedKind = kind as MemberKind;
  const rawRole = ownField(input, 'role');
  const role = (
    rawRole === undefined ? ROLE_FOR_KIND[typedKind] : rawRole
  ) as CompositionRole;
  if (role !== ROLE_FOR_KIND[typedKind]) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `Member ${alias} must use role ${ROLE_FOR_KIND[typedKind]}.`,
      alias
    );
  }
  const material = availability === 'material';
  if (typedKind === 'v5-image') return normalizeV5(alias, input, material);
  if (typedKind === 'v4-pack') return normalizeV4(alias, input, material);
  if (typedKind === 'kar-sidecar')
    return normalizeKar(alias, input, material, host, context, hostBytes);
  if (typedKind === 'domain-pack')
    return normalizeDomain(alias, input, material, context);
  if (typedKind === 'excerpt') return normalizeExcerpt(alias, input, material);
  return normalizeNested(alias, input, material);
}

function normalizeV5(
  alias: string,
  input: Record<string, unknown>,
  material: boolean
): V5Member {
  const rawBytes = ownField(input, 'bytes');
  const rawKnowledgeRoot = ownField(input, 'knowledgeRoot');
  const rawStateRoot = ownField(input, 'stateRoot');
  const rawObjectRoot = ownField(input, 'objectRoot');
  const rawCommitDigest = ownField(input, 'commitDigest');
  const rawSha256 = ownField(input, 'sha256');
  if (rawBytes !== undefined) {
    const bytes = snapshotBytes(rawBytes, alias);
    const image = mountImage(bytes, alias);
    const member: V5Member = {
      alias,
      kind: 'v5-image',
      role: 'dependency',
      stateRoot: image.stateRoot,
      objectRoot: image.commit.objectRoot,
      commitDigest: image.commitDigest,
      sha256: fileSha256(bytes),
    };
    if (rawKnowledgeRoot !== undefined)
      member.knowledgeRoot = requireDigest(
        rawKnowledgeRoot,
        `${alias}.knowledgeRoot`
      );
    agree(member.stateRoot, rawStateRoot, `${alias}.stateRoot`);
    agree(member.objectRoot, rawObjectRoot, `${alias}.objectRoot`);
    agree(member.commitDigest, rawCommitDigest, `${alias}.commitDigest`);
    agree(member.sha256, rawSha256, `${alias}.sha256`);
    return member;
  }
  if (material)
    throw new CompositionError(
      'COMPOSITION_MEMBER_MISSING',
      `Missing bytes for ${alias}.`,
      alias
    );
  const member: V5Member = {
    alias,
    kind: 'v5-image',
    role: 'dependency',
    stateRoot: requireDigest(rawStateRoot, `${alias}.stateRoot`),
    objectRoot: requireDigest(rawObjectRoot, `${alias}.objectRoot`),
    commitDigest: requireDigest(rawCommitDigest, `${alias}.commitDigest`),
    sha256: requireDigest(rawSha256, `${alias}.sha256`),
  };
  if (rawKnowledgeRoot !== undefined)
    member.knowledgeRoot = requireDigest(
      rawKnowledgeRoot,
      `${alias}.knowledgeRoot`
    );
  return member;
}

function normalizeV4(
  alias: string,
  input: Record<string, unknown>,
  material: boolean
): V4Member {
  const rawBytes = ownField(input, 'bytes');
  const rawPackDigest = ownField(input, 'packDigest');
  const rawManifestDigest = ownField(input, 'manifestDigest');
  const rawSha256 = ownField(input, 'sha256');
  if (rawBytes !== undefined) {
    const bytes = snapshotBytes(rawBytes, alias);
    const inspected = inspectV4(bytes, alias);
    const member: V4Member = {
      alias,
      kind: 'v4-pack',
      role: 'dependency',
      packDigest: requireDigest(inspected.packDigest, `${alias}.packDigest`),
      manifestDigest: requireDigest(
        inspected.manifestDigest,
        `${alias}.manifestDigest`
      ),
      sha256: fileSha256(bytes),
    };
    agree(member.packDigest, rawPackDigest, `${alias}.packDigest`);
    agree(member.manifestDigest, rawManifestDigest, `${alias}.manifestDigest`);
    agree(member.sha256, rawSha256, `${alias}.sha256`);
    return member;
  }
  if (material)
    throw new CompositionError(
      'COMPOSITION_MEMBER_MISSING',
      `Missing bytes for ${alias}.`,
      alias
    );
  return {
    alias,
    kind: 'v4-pack',
    role: 'dependency',
    packDigest: requireDigest(rawPackDigest, `${alias}.packDigest`),
    manifestDigest: requireDigest(rawManifestDigest, `${alias}.manifestDigest`),
    sha256: requireDigest(rawSha256, `${alias}.sha256`),
  };
}

function normalizeKar(
  alias: string,
  input: Record<string, unknown>,
  material: boolean,
  host: CompositionHost,
  context: CreateContext,
  hostBytes: Uint8Array | undefined
): KarMember {
  const rawBindsTo = ownField(input, 'bindsTo');
  const bindsTo =
    rawBindsTo === 'host'
      ? 'host'
      : requireToken(rawBindsTo, `${alias}.bindsTo`);
  if (bindsTo === 'host' && host.kind !== 'v5-image') {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      `${alias} binds to a host image that is not set.`,
      alias
    );
  }
  const rawSemanticRoot = ownField(input, 'semanticRoot');
  const rawKnowledgeRoot = ownField(input, 'knowledgeRoot');
  const rawSha256 = ownField(input, 'sha256');
  const rawBytes = ownField(input, 'bytes');
  let semanticRoot = rawSemanticRoot;
  let knowledgeRoot = rawKnowledgeRoot;
  let sha = rawSha256;
  if (rawBytes !== undefined) {
    const bytes = snapshotBytes(rawBytes, alias);
    const actualSha = fileSha256(bytes);
    sha = actualSha;
    agree(actualSha, rawSha256, `${alias}.sha256`);
    const imageBytes =
      bindsTo === 'host'
        ? hostBytes
        : imageBytesFor(bindsTo, context.members, alias);
    if (material && (!imageBytes || !context.karBinder)) {
      throw new CompositionError(
        'COMPOSITION_KAR_UNBOUND',
        `${alias} requires its bound V5 image bytes and a karBinder.`,
        alias
      );
    }
    if (imageBytes && context.karBinder) {
      const bound = bindKar(context.karBinder, imageBytes, bytes, alias);
      const image = mountImage(
        imageBytes,
        bindsTo === 'host' ? 'host' : bindsTo
      );
      if (
        bound.stateRoot !== image.stateRoot ||
        bound.objectRoot !== image.commit.objectRoot ||
        bound.commitDigest !== image.commitDigest
      ) {
        throw new CompositionError(
          'COMPOSITION_KAR_UNBOUND',
          `${alias} KAR binding roots do not match ${bindsTo}.`,
          alias
        );
      }
      agree(bound.semanticRoot, rawSemanticRoot, `${alias}.semanticRoot`);
      agree(bound.knowledgeRoot, rawKnowledgeRoot, `${alias}.knowledgeRoot`);
      semanticRoot = bound.semanticRoot;
      knowledgeRoot = bound.knowledgeRoot;
      if (
        bindsTo === 'host' &&
        host.kind === 'v5-image' &&
        host.knowledgeRoot &&
        host.knowledgeRoot !== knowledgeRoot
      ) {
        throw new CompositionError(
          'COMPOSITION_KAR_UNBOUND',
          `${alias} knowledgeRoot does not match the host.`,
          alias
        );
      }
    }
  } else if (material) {
    throw new CompositionError(
      'COMPOSITION_MEMBER_MISSING',
      `Missing bytes for ${alias}.`,
      alias
    );
  }
  if (!isDigest(semanticRoot) || !isDigest(knowledgeRoot) || !isDigest(sha)) {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      `${alias} needs a bound knowledgeRoot, semanticRoot, and sha256.`,
      alias
    );
  }
  const imageRoot = knowledgeRootFor(bindsTo, host, context.members);
  if (imageRoot && imageRoot !== knowledgeRoot) {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      `${alias} knowledgeRoot does not match ${bindsTo}.`,
      alias
    );
  }
  if (!imageRoot) {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      `${alias} binds to ${bindsTo}, which has no knowledgeRoot.`,
      alias
    );
  }
  return {
    alias,
    kind: 'kar-sidecar',
    role: 'evidence',
    bindsTo,
    semanticRoot,
    knowledgeRoot,
    sha256: sha,
  };
}

function normalizeDomain(
  alias: string,
  input: Record<string, unknown>,
  material: boolean,
  context: CreateContext
): DomainMember {
  const rawId = ownField(input, 'id');
  const rawVersion = ownField(input, 'version');
  const rawRoot = ownField(input, 'root');
  const rawFilesRoot = ownField(input, 'filesRoot');
  const rawFiles = ownField(input, 'files');
  let id = rawId;
  let version = rawVersion;
  let root = rawRoot;
  let filesRoot = rawFilesRoot;
  if (rawFiles !== undefined) {
    const files = normalizeFiles(rawFiles, alias);
    filesRoot = compositionFileSetRoot(
      files.map((file) => ({ path: file.path, sha256: fileSha256(file.bytes) }))
    );
    if (!context.domainPackRoot) {
      throw new CompositionError(
        'COMPOSITION_DOMAIN_PACK_UNVERIFIED',
        `${alias} needs a domainPackRoot resolver.`,
        alias
      );
    }
    const identity = context.domainPackRoot(files);
    if (!identity || !isPlainObject(identity)) {
      throw new CompositionError(
        'COMPOSITION_DOMAIN_PACK_UNVERIFIED',
        `${alias} domain pack did not verify.`,
        alias
      );
    }
    id = ownField(identity, 'id');
    version = ownField(identity, 'version');
    root = ownField(identity, 'root');
  } else if (material) {
    throw new CompositionError(
      'COMPOSITION_MEMBER_MISSING',
      `Missing files for ${alias}.`,
      alias
    );
  }
  if (
    !validPackToken(id) ||
    !validPackToken(version) ||
    !isDigest(root) ||
    !isDigest(filesRoot)
  ) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `${alias} needs id, version, root, and filesRoot.`,
      alias
    );
  }
  agree(root, rawRoot, `${alias}.root`);
  agree(filesRoot, rawFilesRoot, `${alias}.filesRoot`);
  if (rawId !== undefined && rawId !== id)
    throw new CompositionError(
      'COMPOSITION_DIGEST_MISMATCH',
      `${alias} id does not match the domain pack.`,
      alias
    );
  if (rawVersion !== undefined && rawVersion !== version)
    throw new CompositionError(
      'COMPOSITION_DIGEST_MISMATCH',
      `${alias} version does not match the domain pack.`,
      alias
    );
  return {
    alias,
    kind: 'domain-pack',
    role: 'vocabulary',
    id,
    version,
    root,
    filesRoot,
  };
}

function normalizeExcerpt(
  alias: string,
  input: Record<string, unknown>,
  material: boolean
): ExcerptMember {
  const rawInclusion = ownField(input, 'inclusion');
  const inclusion =
    rawInclusion === undefined
      ? material
        ? 'included'
        : undefined
      : rawInclusion;
  if (inclusion !== 'included' && inclusion !== 'digest-bound') {
    throw new CompositionError(
      'EXCERPT_INVALID',
      `${alias} inclusion must be included or digest-bound.`,
      alias
    );
  }
  if (material && inclusion !== 'included') {
    throw new CompositionError(
      'EXCERPT_INVALID',
      `${alias} material excerpt must be included.`,
      alias
    );
  }
  return {
    alias,
    kind: 'excerpt',
    role: 'excerpt',
    excerptRoot: requireDigest(
      ownField(input, 'excerptRoot'),
      `${alias}.excerptRoot`,
      'EXCERPT_INVALID'
    ),
    parentStateRoot: requireDigest(
      ownField(input, 'parentStateRoot'),
      `${alias}.parentStateRoot`,
      'EXCERPT_INVALID'
    ),
    parentObjectRoot: requireDigest(
      ownField(input, 'parentObjectRoot'),
      `${alias}.parentObjectRoot`,
      'EXCERPT_INVALID'
    ),
    parentCommitDigest: requireDigest(
      ownField(input, 'parentCommitDigest'),
      `${alias}.parentCommitDigest`,
      'EXCERPT_INVALID'
    ),
    inclusion,
  };
}

function normalizeNested(
  alias: string,
  input: Record<string, unknown>,
  material: boolean
): NestedMember {
  const rawRecord = ownField(input, 'record');
  const rawCompositionRoot = ownField(input, 'compositionRoot');
  if (rawRecord !== undefined) {
    const nested = assertCompositionRoot(rawRecord);
    if (
      rawCompositionRoot !== undefined &&
      rawCompositionRoot !== nested.compositionRoot
    ) {
      throw new CompositionError(
        'COMPOSITION_DIGEST_MISMATCH',
        `${alias} compositionRoot does not match the nested record.`,
        alias
      );
    }
    return {
      alias,
      kind: 'composition',
      role: 'nested',
      compositionRoot: nested.compositionRoot,
    };
  }
  if (material && rawCompositionRoot === undefined) {
    throw new CompositionError(
      'COMPOSITION_MEMBER_MISSING',
      `Missing nested record for ${alias}.`,
      alias
    );
  }
  return {
    alias,
    kind: 'composition',
    role: 'nested',
    compositionRoot: requireDigest(
      rawCompositionRoot,
      `${alias}.compositionRoot`
    ),
  };
}

function normalizePolicy(
  input: unknown,
  members: CompositionMember[]
): CompositionPolicy {
  if (input !== undefined && !isPlainObject(input)) {
    throw new CompositionError(
      'COMPOSITION_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  }
  if (input !== undefined) {
    exactKeys(
      input,
      ['default', 'allow', 'deny'],
      'policy',
      'COMPOSITION_POLICY_INVALID'
    );
  }
  const rawDefault = input ? ownField(input, 'default') : undefined;
  const rawAllow = input ? ownField(input, 'allow') : undefined;
  const rawDeny = input ? ownField(input, 'deny') : undefined;
  const policyDefault = rawDefault === undefined ? 'allow' : rawDefault;
  if (policyDefault !== 'allow' && policyDefault !== 'deny') {
    throw new CompositionError(
      'COMPOSITION_POLICY_INVALID',
      'Policy default must be allow or deny.',
      'policy.default'
    );
  }
  const allow = sortEntries(
    rawAllow === undefined ? [] : parseEntries(rawAllow, 'policy.allow')
  );
  const deny = sortEntries(
    rawDeny === undefined ? [] : parseEntries(rawDeny, 'policy.deny')
  );
  rejectDuplicatePolicyEntries(allow, 'policy.allow');
  rejectDuplicatePolicyEntries(deny, 'policy.deny');
  const policy: CompositionPolicy = {
    default: policyDefault,
    allow,
    deny,
  };
  assertPolicyTargets(policy, members);
  enforcePolicy(policy, members);
  return policy;
}

function parseHost(value: unknown): CompositionHost {
  if (!isPlainObject(value))
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Host must be an object.',
      'host'
    );
  const kind = ownField(value, 'kind');
  if (kind === 'none') {
    exactKeys(value, ['kind'], 'host');
    return { kind: 'none' };
  }
  if (kind !== 'v5-image')
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Host kind must be none or v5-image.',
      'host.kind'
    );
  exactKeys(
    value,
    ['kind', 'stateRoot', 'objectRoot', 'commitDigest', 'knowledgeRoot'],
    'host'
  );
  const host: CompositionHost = {
    kind: 'v5-image',
    stateRoot: requireDigest(ownField(value, 'stateRoot'), 'host.stateRoot'),
    objectRoot: requireDigest(ownField(value, 'objectRoot'), 'host.objectRoot'),
    commitDigest: requireDigest(
      ownField(value, 'commitDigest'),
      'host.commitDigest'
    ),
  };
  const rawKnowledgeRoot = ownField(value, 'knowledgeRoot');
  if (rawKnowledgeRoot !== undefined)
    host.knowledgeRoot = requireDigest(rawKnowledgeRoot, 'host.knowledgeRoot');
  return host;
}

function parseMembers(value: unknown): CompositionMember[] {
  const items = requireDenseArray(
    value,
    'members',
    'COMPOSITION_INVALID',
    COMPOSITION_MAX_MEMBERS
  );
  if (items.length === 0) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `members must contain 1\u2013${COMPOSITION_MAX_MEMBERS} entries.`,
      'members'
    );
  }
  const members = items.map((entry, index) =>
    parseMember(entry, `members[${index}]`)
  );
  const sorted = [...members].sort((left, right) =>
    compareUtf16(left.alias, right.alias)
  );
  if (members.some((member, index) => member.alias !== sorted[index].alias)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'members must be sorted by alias.',
      'members'
    );
  }
  return members;
}

function parseMember(value: unknown, path: string): CompositionMember {
  if (!isPlainObject(value))
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Member must be an object.',
      path
    );
  const alias = requireToken(ownField(value, 'alias'), `${path}.alias`, 'host');
  const kind = ownField(value, 'kind');
  if (typeof kind !== 'string' || !MEMBER_KINDS.includes(kind as MemberKind)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `Unknown member kind at ${path}.`,
      alias
    );
  }
  const typed = kind as MemberKind;
  if (ownField(value, 'role') !== ROLE_FOR_KIND[typed]) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `${alias} must use role ${ROLE_FOR_KIND[typed]}.`,
      alias
    );
  }
  if (typed === 'v5-image') {
    exactKeys(
      value,
      [
        'alias',
        'kind',
        'role',
        'stateRoot',
        'objectRoot',
        'commitDigest',
        'sha256',
        'knowledgeRoot',
      ],
      alias
    );
    const member: V5Member = {
      alias,
      kind: 'v5-image',
      role: 'dependency',
      stateRoot: requireDigest(
        ownField(value, 'stateRoot'),
        `${alias}.stateRoot`
      ),
      objectRoot: requireDigest(
        ownField(value, 'objectRoot'),
        `${alias}.objectRoot`
      ),
      commitDigest: requireDigest(
        ownField(value, 'commitDigest'),
        `${alias}.commitDigest`
      ),
      sha256: requireDigest(ownField(value, 'sha256'), `${alias}.sha256`),
    };
    const rawKnowledgeRoot = ownField(value, 'knowledgeRoot');
    if (rawKnowledgeRoot !== undefined)
      member.knowledgeRoot = requireDigest(
        rawKnowledgeRoot,
        `${alias}.knowledgeRoot`
      );
    return member;
  }
  if (typed === 'v4-pack') {
    exactKeys(
      value,
      ['alias', 'kind', 'role', 'packDigest', 'manifestDigest', 'sha256'],
      alias
    );
    return {
      alias,
      kind: 'v4-pack',
      role: 'dependency',
      packDigest: requireDigest(
        ownField(value, 'packDigest'),
        `${alias}.packDigest`
      ),
      manifestDigest: requireDigest(
        ownField(value, 'manifestDigest'),
        `${alias}.manifestDigest`
      ),
      sha256: requireDigest(ownField(value, 'sha256'), `${alias}.sha256`),
    };
  }
  if (typed === 'kar-sidecar') {
    exactKeys(
      value,
      [
        'alias',
        'kind',
        'role',
        'bindsTo',
        'semanticRoot',
        'knowledgeRoot',
        'sha256',
      ],
      alias
    );
    const rawBindsTo = ownField(value, 'bindsTo');
    const bindsTo =
      rawBindsTo === 'host'
        ? 'host'
        : requireToken(rawBindsTo, `${alias}.bindsTo`);
    return {
      alias,
      kind: 'kar-sidecar',
      role: 'evidence',
      bindsTo,
      semanticRoot: requireDigest(
        ownField(value, 'semanticRoot'),
        `${alias}.semanticRoot`
      ),
      knowledgeRoot: requireDigest(
        ownField(value, 'knowledgeRoot'),
        `${alias}.knowledgeRoot`
      ),
      sha256: requireDigest(ownField(value, 'sha256'), `${alias}.sha256`),
    };
  }
  if (typed === 'domain-pack') {
    exactKeys(
      value,
      ['alias', 'kind', 'role', 'id', 'version', 'root', 'filesRoot'],
      alias
    );
    const id = ownField(value, 'id');
    const version = ownField(value, 'version');
    if (!validPackToken(id) || !validPackToken(version)) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        `${alias} id and version must be tokens.`,
        alias
      );
    }
    return {
      alias,
      kind: 'domain-pack',
      role: 'vocabulary',
      id,
      version,
      root: requireDigest(ownField(value, 'root'), `${alias}.root`),
      filesRoot: requireDigest(
        ownField(value, 'filesRoot'),
        `${alias}.filesRoot`
      ),
    };
  }
  if (typed === 'excerpt') {
    exactKeys(
      value,
      [
        'alias',
        'kind',
        'role',
        'excerptRoot',
        'parentStateRoot',
        'parentObjectRoot',
        'parentCommitDigest',
        'inclusion',
      ],
      alias
    );
    const inclusion = ownField(value, 'inclusion');
    if (inclusion !== 'included' && inclusion !== 'digest-bound') {
      throw new CompositionError(
        'EXCERPT_INVALID',
        `${alias} inclusion is invalid.`,
        alias
      );
    }
    return {
      alias,
      kind: 'excerpt',
      role: 'excerpt',
      excerptRoot: requireDigest(
        ownField(value, 'excerptRoot'),
        `${alias}.excerptRoot`,
        'EXCERPT_INVALID'
      ),
      parentStateRoot: requireDigest(
        ownField(value, 'parentStateRoot'),
        `${alias}.parentStateRoot`,
        'EXCERPT_INVALID'
      ),
      parentObjectRoot: requireDigest(
        ownField(value, 'parentObjectRoot'),
        `${alias}.parentObjectRoot`,
        'EXCERPT_INVALID'
      ),
      parentCommitDigest: requireDigest(
        ownField(value, 'parentCommitDigest'),
        `${alias}.parentCommitDigest`,
        'EXCERPT_INVALID'
      ),
      inclusion,
    };
  }
  exactKeys(value, ['alias', 'kind', 'role', 'compositionRoot'], alias);
  return {
    alias,
    kind: 'composition',
    role: 'nested',
    compositionRoot: requireDigest(
      ownField(value, 'compositionRoot'),
      `${alias}.compositionRoot`
    ),
  };
}

function parsePolicy(
  value: unknown,
  members: CompositionMember[]
): CompositionPolicy {
  if (!isPlainObject(value))
    throw new CompositionError(
      'COMPOSITION_POLICY_INVALID',
      'Policy must be an object.',
      'policy'
    );
  exactKeys(
    value,
    ['default', 'allow', 'deny'],
    'policy',
    'COMPOSITION_POLICY_INVALID'
  );
  const policyDefault = ownField(value, 'default');
  if (policyDefault !== 'allow' && policyDefault !== 'deny') {
    throw new CompositionError(
      'COMPOSITION_POLICY_INVALID',
      'Policy default must be allow or deny.',
      'policy.default'
    );
  }
  const policy: CompositionPolicy = {
    default: policyDefault,
    allow: parseEntries(ownField(value, 'allow'), 'policy.allow'),
    deny: parseEntries(ownField(value, 'deny'), 'policy.deny'),
  };
  const sortedAllow = sortEntries(policy.allow);
  const sortedDeny = sortEntries(policy.deny);
  if (
    policy.allow.some(
      (entry, index) =>
        entry.alias !== sortedAllow[index].alias ||
        entry.kind !== sortedAllow[index].kind
    )
  ) {
    throw new CompositionError(
      'COMPOSITION_POLICY_INVALID',
      'policy.allow must be sorted.',
      'policy.allow'
    );
  }
  if (
    policy.deny.some(
      (entry, index) =>
        entry.alias !== sortedDeny[index].alias ||
        entry.kind !== sortedDeny[index].kind
    )
  ) {
    throw new CompositionError(
      'COMPOSITION_POLICY_INVALID',
      'policy.deny must be sorted.',
      'policy.deny'
    );
  }
  rejectDuplicatePolicyEntries(policy.allow, 'policy.allow');
  rejectDuplicatePolicyEntries(policy.deny, 'policy.deny');
  assertPolicyTargets(policy, members);
  enforcePolicy(policy, members);
  return policy;
}

function parseEntries(value: unknown, path: string): PolicyEntry[] {
  const items = requireDenseArray(
    value,
    path,
    'COMPOSITION_POLICY_INVALID',
    COMPOSITION_MAX_MEMBERS
  );
  return items.map((entry, index) => {
    if (!isPlainObject(entry))
      throw new CompositionError(
        'COMPOSITION_POLICY_INVALID',
        `${path}[${index}] must be an object.`,
        path
      );
    exactKeys(
      entry,
      ['alias', 'kind'],
      `${path}[${index}]`,
      'COMPOSITION_POLICY_INVALID'
    );
    const alias = requireToken(
      ownField(entry, 'alias'),
      `${path}[${index}].alias`
    );
    const kind = ownField(entry, 'kind');
    if (
      typeof kind !== 'string' ||
      !MEMBER_KINDS.includes(kind as MemberKind)
    ) {
      throw new CompositionError(
        'COMPOSITION_POLICY_INVALID',
        `${path}[${index}].kind is unknown.`,
        alias
      );
    }
    return { alias, kind: kind as MemberKind };
  });
}

function rejectDuplicatePolicyEntries(
  entries: PolicyEntry[],
  path: string
): void {
  const seen = new Set<string>();
  for (const entry of entries) {
    const key = `${entry.alias}\0${entry.kind}`;
    if (seen.has(key)) {
      throw new CompositionError(
        'COMPOSITION_POLICY_INVALID',
        `${path} contains duplicate entry for ${entry.alias}.`,
        path
      );
    }
    seen.add(key);
  }
}

function sortEntries(entries: PolicyEntry[]): PolicyEntry[] {
  return [...entries].sort(
    (left, right) =>
      compareUtf16(left.alias, right.alias) ||
      compareUtf16(left.kind, right.kind)
  );
}

function assertPolicyTargets(
  policy: CompositionPolicy,
  members: CompositionMember[]
): void {
  const known = new Map(members.map((member) => [member.alias, member.kind]));
  for (const entry of [...policy.allow, ...policy.deny]) {
    const kind = known.get(entry.alias);
    if (!kind || kind !== entry.kind) {
      throw new CompositionError(
        'COMPOSITION_POLICY_INVALID',
        `Policy names ${entry.alias} as ${entry.kind}, which is not a member.`,
        entry.alias
      );
    }
  }
}

function enforcePolicy(
  policy: CompositionPolicy,
  members: CompositionMember[]
): void {
  for (const member of members) {
    const denied = policy.deny.some(
      (entry) => entry.alias === member.alias && entry.kind === member.kind
    );
    const allowed = policy.allow.some(
      (entry) => entry.alias === member.alias && entry.kind === member.kind
    );
    if (denied || (policy.default === 'deny' && !allowed)) {
      throw new CompositionError(
        'COMPOSITION_POLICY_DENIED',
        `Policy denies ${member.alias}.`,
        member.alias
      );
    }
  }
}

function rejectDuplicates(
  host: CompositionHost,
  members: CompositionMember[]
): void {
  const aliases = new Set<string>();
  const identities = new Set<string>();
  for (const member of members) {
    if (aliases.has(member.alias))
      throw new CompositionError(
        'COMPOSITION_DUPLICATE',
        `Duplicate alias ${member.alias}.`,
        member.alias
      );
    aliases.add(member.alias);
    const identity = primaryIdentity(member);
    if (identities.has(identity))
      throw new CompositionError(
        'COMPOSITION_DUPLICATE',
        `Duplicate member identity ${identity}.`,
        member.alias
      );
    identities.add(identity);
    if (
      member.kind === 'v5-image' &&
      host.kind === 'v5-image' &&
      member.stateRoot === host.stateRoot
    ) {
      throw new CompositionError(
        'COMPOSITION_DUPLICATE',
        `${member.alias} repeats the host stateRoot.`,
        member.alias
      );
    }
    if (member.kind === 'kar-sidecar') {
      const target =
        member.bindsTo === 'host'
          ? host
          : members.find((item) => item.alias === member.bindsTo);
      if (
        !target ||
        (member.bindsTo !== 'host' && target.kind !== 'v5-image') ||
        (member.bindsTo === 'host' && host.kind !== 'v5-image')
      ) {
        throw new CompositionError(
          'COMPOSITION_KAR_UNBOUND',
          `${member.alias} does not bind to a V5 image.`,
          member.alias
        );
      }
      if (
        target.kind !== 'v5-image' ||
        target.knowledgeRoot !== member.knowledgeRoot
      ) {
        throw new CompositionError(
          'COMPOSITION_KAR_UNBOUND',
          `${member.alias} knowledgeRoot does not match ${member.bindsTo}.`,
          member.alias
        );
      }
    }
  }
}

function primaryIdentity(member: CompositionMember): string {
  if (member.kind === 'v5-image') return `v5:${member.stateRoot}`;
  if (member.kind === 'v4-pack') return `v4:${member.packDigest}`;
  if (member.kind === 'kar-sidecar')
    return `kar:${member.bindsTo}:${member.semanticRoot}`;
  if (member.kind === 'domain-pack') return `domain:${member.root}`;
  if (member.kind === 'excerpt') return `excerpt:${member.excerptRoot}`;
  return `composition:${member.compositionRoot}`;
}

function walk(
  record: CompositionRecord,
  stack: string[],
  seen: Set<CompositionRecord>,
  context: VerifyContext,
  requireMaterial: boolean
): CompositionMemberStatus[] {
  if (stack.length >= COMPOSITION_MAX_DEPTH) {
    throw new CompositionError(
      'COMPOSITION_DEPTH_EXCEEDED',
      'Composition nesting is deeper than 8.',
      'members'
    );
  }
  if (stack.includes(record.compositionRoot) || seen.has(record)) {
    throw new CompositionError(
      'COMPOSITION_CYCLE',
      'Composition records form a cycle.',
      'members'
    );
  }
  seen.add(record);
  if (context.options.hostBytes)
    checkHostBytes(record.host, context.options.hostBytes);
  else if (requireMaterial && record.host.kind === 'v5-image') {
    throw new CompositionError(
      'COMPOSITION_MEMBER_MISSING',
      'Material composition is missing the host image.',
      'host'
    );
  }
  const next = stack.concat(record.compositionRoot);
  const statuses: CompositionMemberStatus[] = [];
  for (const member of record.members) {
    const suppliedEntry = context.members
      ? readCachedEntry(context.members, member.alias)
      : undefined;
    if (
      suppliedEntry &&
      suppliedEntry.present &&
      suppliedEntry.value !== undefined
    ) {
      const material = getMemberMaterial(
        context,
        member.alias,
        suppliedEntry.value
      );
      checkMemberMaterial(member, material, record, context, next, seen);
      statuses.push({ alias: member.alias, status: 'material' });
    } else if (
      requireMaterial ||
      (member.kind === 'excerpt' && member.inclusion === 'included')
    ) {
      throw new CompositionError(
        'COMPOSITION_MEMBER_MISSING',
        `Missing material for ${member.alias}.`,
        member.alias
      );
    } else if (member.kind === 'composition' && context.nested) {
      const nestedEntry = readCachedEntry(
        context.nested,
        member.compositionRoot
      );
      if (nestedEntry.present && nestedEntry.value !== undefined) {
        if (!isPlainObject(nestedEntry.value)) {
          throw new CompositionError(
            'COMPOSITION_INVALID',
            `Nested supply for ${member.alias} must be an object.`,
            member.alias
          );
        }
        const supplyCache = createCachedMap(nestedEntry.value);
        const childMembersEntry = readCachedEntry(supplyCache, 'members');
        if (
          childMembersEntry.present &&
          childMembersEntry.value !== undefined &&
          !isPlainObject(childMembersEntry.value)
        ) {
          throw new CompositionError(
            'COMPOSITION_INVALID',
            `Nested members for ${member.alias} must be an object.`,
            member.alias
          );
        }
        const childHostBytesEntry = readCachedEntry(supplyCache, 'hostBytes');
        const childRecordEntry = readCachedEntry(supplyCache, 'record');
        checkNested(
          member,
          childRecordEntry.present ? childRecordEntry.value : undefined,
          {
            options: {
              ...context.options,
              members:
                childMembersEntry.present &&
                childMembersEntry.value !== undefined
                  ? (childMembersEntry.value as Record<string, MemberMaterial>)
                  : undefined,
              hostBytes:
                childHostBytesEntry.present &&
                childHostBytesEntry.value !== undefined
                  ? snapshotBytes(
                      childHostBytesEntry.value,
                      `${member.alias}.host`
                    )
                  : undefined,
            },
            members:
              childMembersEntry.present && childMembersEntry.value !== undefined
                ? createCachedMap(
                    childMembersEntry.value as Record<string, unknown>
                  )
                : undefined,
            memberMaterials: Object.create(null),
            nested: context.nested,
          },
          next,
          seen
        );
        statuses.push({ alias: member.alias, status: 'material' });
      } else {
        statuses.push({ alias: member.alias, status: 'digest-bound' });
      }
    } else {
      statuses.push({ alias: member.alias, status: 'digest-bound' });
    }
  }
  seen.delete(record);
  return statuses;
}

function checkHostBytes(host: CompositionHost, bytes: Uint8Array): void {
  if (host.kind !== 'v5-image')
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Host bytes were supplied for an empty host.',
      'host'
    );
  const image = mountImage(bytes, 'host');
  if (
    image.stateRoot !== host.stateRoot ||
    image.commit.objectRoot !== host.objectRoot ||
    image.commitDigest !== host.commitDigest
  ) {
    throw new CompositionError(
      'COMPOSITION_DIGEST_MISMATCH',
      'Host image roots do not match the record.',
      'host'
    );
  }
}

function checkMemberMaterial(
  member: CompositionMember,
  material: CachedMap,
  record: CompositionRecord,
  context: VerifyContext,
  stack: string[],
  seen: Set<CompositionRecord>
): void {
  if (member.kind === 'excerpt') {
    const excerptEntry = readCachedEntry(material, 'excerpt');
    if (!excerptEntry.present) {
      // A parent image or a declared excerptRoot cannot show which objects the
      // excerpt commits to. Only the excerpt record itself verifies.
      throw new CompositionError(
        'COMPOSITION_MEMBER_MISSING',
        `${member.alias} needs its excerpt record.`,
        member.alias
      );
    }
    const parsedExcerpt = parseExcerpt(excerptEntry.value);
    if (
      parsedExcerpt.inclusion !== member.inclusion ||
      parsedExcerpt.parent.stateRoot !== member.parentStateRoot ||
      parsedExcerpt.parent.objectRoot !== member.parentObjectRoot ||
      parsedExcerpt.parent.commitDigest !== member.parentCommitDigest
    ) {
      throw new CompositionError(
        'EXCERPT_INCLUSION_MISMATCH',
        `${member.alias} excerpt does not match the record.`,
        member.alias
      );
    }
    const parentBytesEntry = readCachedEntry(material, 'parentBytes');
    const rawParentBytes = parentBytesEntry.present
      ? parentBytesEntry.value
      : undefined;
    if (member.inclusion === 'included' && rawParentBytes === undefined) {
      throw new CompositionError(
        'EXCERPT_PARENT_MISSING',
        `${member.alias} inclusion requires the parent image.`,
        member.alias
      );
    }
    const parentBytes =
      rawParentBytes !== undefined
        ? snapshotBytes(rawParentBytes, `${member.alias}.parentBytes`)
        : undefined;
    const verdict = verifyBoundedExcerpt(
      parsedExcerpt,
      parentBytes ? { imageBytes: parentBytes } : {}
    );
    if (!verdict.ok) {
      throw new CompositionError(
        verdict.code,
        `${member.alias} excerpt did not verify.`,
        member.alias
      );
    }
    if (verdict.excerptRoot !== member.excerptRoot) {
      throw new CompositionError(
        'EXCERPT_INCLUSION_MISMATCH',
        `${member.alias} excerptRoot does not match.`,
        member.alias
      );
    }
    return;
  }
  if (member.kind !== 'domain-pack' && member.kind !== 'composition') {
    const bytes = readCachedBytes(material, 'bytes', member.alias);
    if (bytes !== undefined) {
      if (member.kind === 'v5-image') {
        const image = mountImage(bytes, member.alias);
        if (
          fileSha256(bytes) !== member.sha256 ||
          image.stateRoot !== member.stateRoot ||
          image.commit.objectRoot !== member.objectRoot ||
          image.commitDigest !== member.commitDigest
        ) {
          throw new CompositionError(
            'COMPOSITION_DIGEST_MISMATCH',
            `${member.alias} image does not match the record.`,
            member.alias
          );
        }
        return;
      }
      if (member.kind === 'v4-pack') {
        const inspected = inspectV4(bytes, member.alias);
        if (
          fileSha256(bytes) !== member.sha256 ||
          inspected.packDigest !== member.packDigest ||
          inspected.manifestDigest !== member.manifestDigest
        ) {
          throw new CompositionError(
            'COMPOSITION_DIGEST_MISMATCH',
            `${member.alias} pack does not match the record.`,
            member.alias
          );
        }
        return;
      }
      if (member.kind === 'kar-sidecar') {
        if (fileSha256(bytes) !== member.sha256) {
          throw new CompositionError(
            'COMPOSITION_DIGEST_MISMATCH',
            `${member.alias} sidecar bytes do not match.`,
            member.alias
          );
        }
        const imageBytes = sidecarImageBytes(member, record, context);
        if (!imageBytes || !context.options.karBinder) {
          throw new CompositionError(
            'COMPOSITION_KAR_UNBOUND',
            `${member.alias} cannot be bound without its image and a KAR binder.`,
            member.alias
          );
        }
        const target =
          member.bindsTo === 'host'
            ? record.host
            : record.members.find((item) => item.alias === member.bindsTo);
        if (!target || target.kind !== 'v5-image') {
          throw new CompositionError(
            'COMPOSITION_KAR_UNBOUND',
            `${member.alias} does not bind to a V5 image.`,
            member.alias
          );
        }
        const bound = bindKar(
          context.options.karBinder,
          imageBytes,
          bytes,
          member.alias
        );
        if (
          bound.semanticRoot !== member.semanticRoot ||
          bound.knowledgeRoot !== member.knowledgeRoot ||
          bound.stateRoot !== target.stateRoot ||
          bound.objectRoot !== target.objectRoot ||
          bound.commitDigest !== target.commitDigest
        ) {
          throw new CompositionError(
            'COMPOSITION_KAR_UNBOUND',
            `${member.alias} is not bound to its image.`,
            member.alias
          );
        }
        return;
      }
    }
  }
  if (member.kind === 'domain-pack') {
    const filesEntry = readCachedEntry(material, 'files');
    if (filesEntry.present) {
      const files = normalizeFiles(filesEntry.value, member.alias);
      const filesRoot = compositionFileSetRoot(
        files.map((file) => ({
          path: file.path,
          sha256: fileSha256(file.bytes),
        }))
      );
      if (filesRoot !== member.filesRoot) {
        throw new CompositionError(
          'COMPOSITION_DIGEST_MISMATCH',
          `${member.alias} filesRoot does not match.`,
          member.alias
        );
      }
      if (!context.options.domainPackRoot) {
        throw new CompositionError(
          'COMPOSITION_DOMAIN_PACK_UNVERIFIED',
          `${member.alias} needs a domainPackRoot resolver.`,
          member.alias
        );
      }
      const identity = context.options.domainPackRoot(files);
      if (
        !identity ||
        !isPlainObject(identity) ||
        ownField(identity, 'id') !== member.id ||
        ownField(identity, 'version') !== member.version ||
        ownField(identity, 'root') !== member.root
      ) {
        throw new CompositionError(
          'COMPOSITION_DOMAIN_PACK_UNVERIFIED',
          `${member.alias} domain pack identity does not match.`,
          member.alias
        );
      }
      return;
    }
  }
  if (member.kind === 'composition') {
    const recordEntry = readCachedEntry(material, 'record');
    if (recordEntry.present) {
      const childMembersEntry = readCachedEntry(material, 'members');
      if (
        childMembersEntry.present &&
        childMembersEntry.value !== undefined &&
        !isPlainObject(childMembersEntry.value)
      ) {
        throw new CompositionError(
          'COMPOSITION_INVALID',
          `Nested members for ${member.alias} must be an object.`,
          member.alias
        );
      }
      const childHostBytesEntry = readCachedEntry(material, 'hostBytes');
      checkNested(
        member,
        recordEntry.value,
        {
          options: {
            ...context.options,
            members:
              childMembersEntry.present && childMembersEntry.value !== undefined
                ? (childMembersEntry.value as Record<string, MemberMaterial>)
                : undefined,
            hostBytes:
              childHostBytesEntry.present &&
              childHostBytesEntry.value !== undefined
                ? snapshotBytes(
                    childHostBytesEntry.value,
                    `${member.alias}.host`
                  )
                : undefined,
          },
          members:
            childMembersEntry.present && childMembersEntry.value !== undefined
              ? createCachedMap(
                  childMembersEntry.value as Record<string, unknown>
                )
              : undefined,
          memberMaterials: Object.create(null),
          nested: context.nested,
        },
        stack,
        seen
      );
      return;
    }
  }
  throw new CompositionError(
    'COMPOSITION_INVALID',
    `Material for ${member.alias} does not match its kind.`,
    member.alias
  );
}

function checkNested(
  member: NestedMember,
  childValue: unknown,
  context: VerifyContext,
  stack: string[],
  seen: Set<CompositionRecord>
): void {
  if (stack.includes(member.compositionRoot)) {
    throw new CompositionError(
      'COMPOSITION_CYCLE',
      'Composition records form a cycle.',
      member.alias
    );
  }
  const child = parseCompositionRecord(childValue);
  if (
    stack.includes(child.compositionRoot) ||
    seen.has(childValue as CompositionRecord)
  ) {
    throw new CompositionError(
      'COMPOSITION_CYCLE',
      'Composition records form a cycle.',
      member.alias
    );
  }
  if (
    child.compositionRoot !== member.compositionRoot ||
    compositionRootOf(child) !== member.compositionRoot
  ) {
    throw new CompositionError(
      'COMPOSITION_DIGEST_MISMATCH',
      `${member.alias} nested compositionRoot does not match.`,
      member.alias
    );
  }
  walk(
    child,
    stack,
    seen,
    context,
    context.options.requireMaterial === true ||
      child.availability === 'material'
  );
}

function sidecarImageBytes(
  member: KarMember,
  record: CompositionRecord,
  context: VerifyContext
): Uint8Array | undefined {
  if (member.bindsTo === 'host')
    return context.options.hostBytes
      ? context.options.hostBytes.slice()
      : undefined;
  const targetEntry = context.members
    ? readCachedEntry(context.members, member.bindsTo)
    : undefined;
  if (targetEntry && targetEntry.present && isPlainObject(targetEntry.value)) {
    const material = getMemberMaterial(
      context,
      member.bindsTo,
      targetEntry.value
    );
    const bytes = readCachedBytes(material, 'bytes', member.bindsTo);
    if (bytes !== undefined) {
      return bytes;
    }
  }
  const declared = record.members.find((item) => item.alias === member.bindsTo);
  if (!declared)
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      `${member.alias} binds to a missing image.`,
      member.alias
    );
  return undefined;
}

function imageBytesFor(
  bindsTo: string,
  members: Record<string, unknown>[],
  alias: string
): Uint8Array | undefined {
  const target = members.find(
    (member) => ownField(member, 'alias') === bindsTo
  );
  if (!target || ownField(target, 'kind') !== 'v5-image') {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      `${alias} binds to ${bindsTo}, which is not a V5 image.`,
      alias
    );
  }
  const rawBytes = ownField(target, 'bytes');
  return rawBytes !== undefined ? snapshotBytes(rawBytes, bindsTo) : undefined;
}

function knowledgeRootFor(
  bindsTo: string,
  host: CompositionHost,
  members: Record<string, unknown>[]
): Digest | undefined {
  if (bindsTo === 'host')
    return host.kind === 'v5-image' ? host.knowledgeRoot : undefined;
  const target = members.find(
    (member) => ownField(member, 'alias') === bindsTo
  );
  const raw = target ? ownField(target, 'knowledgeRoot') : undefined;
  return isDigest(raw) ? raw : undefined;
}

function bindKar(
  binder: (image: Uint8Array, graph: Uint8Array) => KarBinding,
  image: Uint8Array,
  graph: Uint8Array,
  alias: string
): KarBinding {
  try {
    const bound = binder(image, graph);
    if (!isPlainObject(bound)) {
      throw new CompositionError(
        'COMPOSITION_KAR_UNBOUND',
        `${alias} KAR binder must return an object.`,
        alias
      );
    }
    return {
      knowledgeRoot: requireDigest(
        ownField(bound, 'knowledgeRoot'),
        `${alias}.knowledgeRoot`,
        'COMPOSITION_KAR_UNBOUND'
      ),
      semanticRoot: requireDigest(
        ownField(bound, 'semanticRoot'),
        `${alias}.semanticRoot`,
        'COMPOSITION_KAR_UNBOUND'
      ),
      stateRoot: requireDigest(
        ownField(bound, 'stateRoot'),
        `${alias}.stateRoot`,
        'COMPOSITION_KAR_UNBOUND'
      ),
      objectRoot: requireDigest(
        ownField(bound, 'objectRoot'),
        `${alias}.objectRoot`,
        'COMPOSITION_KAR_UNBOUND'
      ),
      commitDigest: requireDigest(
        ownField(bound, 'commitDigest'),
        `${alias}.commitDigest`,
        'COMPOSITION_KAR_UNBOUND'
      ),
    };
  } catch (error) {
    if (isCompositionError(error)) throw error;
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      safeCompositionMessage(error, 'KAR binding failed.'),
      alias,
      error
    );
  }
}

function mountImage(bytes: Uint8Array, path: string): KnowledgeImageV5 {
  try {
    return mountKnowledgeImageV5(bytes);
  } catch (error) {
    if (isCompositionError(error)) throw error;
    throw new CompositionError(
      'COMPOSITION_DIGEST_MISMATCH',
      safeCompositionMessage(error, 'Failed to mount V5 image.'),
      path,
      error
    );
  }
}

function inspectV4(
  bytes: Uint8Array,
  path: string
): { packDigest: string; manifestDigest: string } {
  try {
    const pack = parsePackV4(toOwnedArrayBuffer(bytes));
    if (!pack.meta.packDigest || !pack.meta.manifestDigest) {
      throw new Error('V4 pack is missing verified digests.');
    }
    return {
      packDigest: pack.meta.packDigest,
      manifestDigest: pack.meta.manifestDigest,
    };
  } catch (error) {
    if (isCompositionError(error)) throw error;
    throw new CompositionError(
      'COMPOSITION_DIGEST_MISMATCH',
      safeCompositionMessage(error, 'Failed to inspect V4 pack.'),
      path,
      error
    );
  }
}

function normalizeFiles(
  files: unknown,
  alias: string
): { path: string; bytes: Uint8Array }[] {
  const items = requireDenseArray(
    files,
    alias,
    'COMPOSITION_INVALID',
    COMPOSITION_MAX_FILES
  );
  if (items.length === 0) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      `${alias} must contain 1\u2013${COMPOSITION_MAX_FILES} files.`,
      alias
    );
  }
  const seen = new Set<string>();
  const rows = items.map((file, index) => {
    if (!isPlainObject(file)) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        `${alias}[${index}] must be an object.`,
        alias
      );
    }
    const filePath = ownField(file, 'path');
    if (!validRelativePath(filePath))
      throw new CompositionError(
        'COMPOSITION_INVALID',
        `${alias} has an invalid file path.`,
        alias
      );
    if (seen.has(filePath))
      throw new CompositionError(
        'COMPOSITION_DUPLICATE',
        `${alias} repeats ${filePath}.`,
        alias
      );
    seen.add(filePath);
    return {
      path: filePath,
      bytes: snapshotBytes(ownField(file, 'bytes'), `${alias}:${filePath}`),
    };
  });
  rows.sort((left, right) => compareUtf16(left.path, right.path));
  return rows;
}

function validPackToken(value: unknown): value is string {
  return typeof value === 'string' && requireTokenOrFalse(value);
}

function requireTokenOrFalse(value: string): boolean {
  try {
    requireToken(value, 'token');
    return true;
  } catch {
    return false;
  }
}

function agree(actual: string, claimed: unknown, path: string): void {
  if (claimed !== undefined && claimed !== actual) {
    throw new CompositionError(
      'COMPOSITION_DIGEST_MISMATCH',
      `${path} does not match the supplied bytes.`,
      path
    );
  }
}
