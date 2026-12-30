import { createKarSession, evaluateKar } from '../experimental/kar/session.js';
import { KarError, type KarEvaluation } from '../experimental/kar/types.js';
import type { KnowledgePolicyV1, Digest } from '../knowledge_image_v5.js';
import { evaluateKnowledgeQueryPolicyV5 } from '../knowledge_policy_v5.js';
import {
  queryKnowledgeImageV5,
  type KnowledgeQueryHitV1,
} from '../knowledge_query_v5.js';
import { mountPackFromBuffer } from '../pack.runtime.js';
import { query, type Hit } from '../query.js';
import { CompositionError, type CompositionCode } from './errors.js';
import {
  parseCompositionRecord,
  verifyCompositionRecord,
  type Availability,
  type CompositionHost,
  type CompositionRecord,
  type CompositionVerifyOptions,
  type KarBinding,
  type MemberKind,
  type MemberMaterial,
} from './record.js';

export type ComposedMemberView = {
  alias: string;
  kind: MemberKind;
  status: 'material' | 'digest-bound';
};

export type ComposedSession = {
  compositionRoot: Digest;
  host: CompositionHost;
  hostBytes?: Uint8Array;
  availability: Availability;
  record: CompositionRecord;
  members: ComposedMemberView[];
  material: Record<string, MemberMaterial>;
};

export type ComposedQueryMemberResult = {
  alias: string;
  kind: MemberKind;
  status: 'queried' | 'not-queryable';
  planRoot?: Digest;
  resultRoot?: Digest;
  hits?: KnowledgeQueryHitV1[] | Hit[];
  authorizationRoot?: Digest;
};

export type ComposedQueryResult = {
  compositionRoot: Digest;
  results: ComposedQueryMemberResult[];
};

export type ComposedQueryInput = {
  eql?: string;
  question?: string;
  principal?: string;
  policy?: KnowledgePolicyV1;
  requirePolicy?: boolean;
  requireQueryable?: boolean;
};

const MAX_COMPOSITION_MEMBERS = 4096;
const MAX_COMPOSITION_FILES = 16_384;
const MAX_MATERIAL_SNAPSHOT_DEPTH = 32;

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
  isArrayBuffer?(value: unknown): boolean;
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
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin as (
  target: number,
  start: number,
  end?: number
) => unknown;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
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
const EVENT_TARGET_BRAND_SYMBOLS: readonly symbol[] = (() => {
  try {
    return typeof EventTarget === 'function'
      ? Object.getOwnPropertySymbols(new EventTarget())
      : [];
  } catch {
    return [];
  }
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

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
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

function safeErrorPath(path: unknown): string | undefined {
  return typeof path === 'string' && !path.includes('\0') ? path : undefined;
}

function isCompositionError(error: unknown): error is CompositionError {
  try {
    return error instanceof CompositionError;
  } catch {
    return false;
  }
}

function isKarError(error: unknown): error is KarError {
  try {
    return error instanceof KarError;
  } catch {
    return false;
  }
}

function safeErrorMessage(error: unknown, fallback: string): string {
  try {
    let raw: unknown;
    if (error instanceof Error || error instanceof KarError) {
      raw = (error as { message?: unknown }).message;
    } else if (typeof error === 'string') {
      raw = error;
    } else if (typeof error === 'symbol') {
      raw = Symbol.prototype.toString.call(error);
    } else if (error !== null && error !== undefined) {
      raw = String(error);
    }
    if (
      typeof raw === 'string' &&
      raw.trim().length > 0 &&
      !raw.includes('\0')
    ) {
      return raw;
    }
  } catch {
    /* hostile throw value (Object.create(null), revoked Proxy, throwing toString) */
  }
  return fallback;
}

function readOwnField(
  value: Record<string, unknown>,
  key: string,
  code: CompositionCode = 'COMPOSITION_INVALID',
  errorMessage = 'Composed session input is malformed.',
  path?: string
): unknown {
  try {
    return hasOwn(value, key) ? value[key] : undefined;
  } catch {
    throw new CompositionError(code, errorMessage, safeErrorPath(path));
  }
}

function readKeysSafe(
  value: Record<string, unknown>,
  code: CompositionCode,
  errorMessage: string,
  path?: string
): string[] {
  try {
    return Object.keys(value);
  } catch {
    throw new CompositionError(code, errorMessage, safeErrorPath(path));
  }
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
    REFLECT_APPLY(promiseThen, value, [NOOP, NOOP]);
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

function hasExoticBrand(value: object): boolean {
  try {
    if (ARRAY_BUFFER_IS_VIEW(value)) return true;
    if (hasOwn(value, Symbol.toStringTag)) return true;
    for (const sym of EVENT_TARGET_BRAND_SYMBOLS) {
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
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isDate?.(value) ||
        NODE_UTIL_TYPES.isRegExp?.(value) ||
        NODE_UTIL_TYPES.isMap?.(value) ||
        NODE_UTIL_TYPES.isSet?.(value) ||
        NODE_UTIL_TYPES.isPromise?.(value) ||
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

  if (canCache && SLOT_CLEARED_OBJECTS.has(value)) {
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
    SLOT_CLEARED_OBJECTS.add(value);
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function isArrayBufferNative(buffer: unknown): buffer is ArrayBuffer {
  if (!buffer || typeof buffer !== 'object') return false;
  if (NODE_UTIL_TYPES?.isArrayBuffer) {
    try {
      return NODE_UTIL_TYPES.isArrayBuffer(buffer);
    } catch {
      return false;
    }
  }
  if (!arrayBufferByteLengthGetter) return false;
  try {
    REFLECT_APPLY(arrayBufferByteLengthGetter, buffer, []);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      if (REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []) === true) {
        return true;
      }
    } catch {
      return true;
    }
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (typedArrayTagGetter) {
    try {
      return REFLECT_APPLY(typedArrayTagGetter, value, []) === 'Uint8Array';
    } catch {
      return false;
    }
  }
  try {
    return value instanceof Uint8Array;
  } catch {
    return false;
  }
}

function copyNonDetachedBytes(value: unknown): Uint8Array | undefined {
  if (!isUint8Array(value)) return undefined;
  try {
    // O(1) ValidateTypedArray rejects detached and shrunk OOB resizable views.
    REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    const buffer = typedArrayBufferGetter
      ? (REFLECT_APPLY(typedArrayBufferGetter, value, []) as ArrayBufferLike)
      : value.buffer;
    if (isArrayBufferNative(buffer) && isDetachedArrayBuffer(buffer)) {
      return undefined;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? (REFLECT_APPLY(typedArrayByteOffsetGetter, value, []) as number)
      : value.byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? (REFLECT_APPLY(typedArrayByteLengthGetter, value, []) as number)
      : value.byteLength;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return undefined;
  }
}

function snapshotDenseArray(
  value: unknown,
  maxLen: number,
  code: CompositionCode,
  errorMessage: string,
  path?: string
): unknown[] {
  if (!safeIsArray(value)) {
    throw new CompositionError(code, errorMessage, safeErrorPath(path));
  }
  let len: unknown;
  try {
    len = value.length;
  } catch {
    throw new CompositionError(code, errorMessage, safeErrorPath(path));
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0 ||
    len > maxLen
  ) {
    throw new CompositionError(code, errorMessage, safeErrorPath(path));
  }
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    let present = false;
    let item: unknown;
    try {
      present = hasOwn(value, i);
      item = present ? value[i] : undefined;
    } catch {
      throw new CompositionError(code, errorMessage, safeErrorPath(path));
    }
    if (!present) {
      throw new CompositionError(code, errorMessage, safeErrorPath(path));
    }
    defineOwnField(out, out.length, item);
  }
  let endLen: unknown;
  try {
    endLen = value.length;
  } catch {
    throw new CompositionError(code, errorMessage, safeErrorPath(path));
  }
  if (!Object.is(endLen, len)) {
    throw new CompositionError(code, errorMessage, safeErrorPath(path));
  }
  return out;
}

export function karCompositionBinder(
  image: Uint8Array,
  graph: Uint8Array
): KarBinding {
  const imageBytes = copyNonDetachedBytes(image);
  const graphBytes = copyNonDetachedBytes(graph);
  if (!imageBytes || !graphBytes) {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      'KAR image and graph must be non-detached Uint8Array values.',
      'graph'
    );
  }
  let session: ReturnType<typeof createKarSession>;
  try {
    session = createKarSession({
      image: imageBytes,
      graph: parseGraph(graphBytes, 'graph'),
    });
  } catch (error) {
    if (isCompositionError(error)) throw error;
    if (isKarError(error)) {
      throw new CompositionError(
        'COMPOSITION_KAR_UNBOUND',
        safeErrorMessage(error, 'KAR session binding failed.'),
        'graph',
        error
      );
    }
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      safeErrorMessage(error, 'KAR session binding failed.'),
      'graph',
      error
    );
  }
  const roots = session.roots;
  if (!roots.stateRoot || !roots.objectRoot || !roots.commitDigest) {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      'KAR session is missing V5 image roots.',
      'graph'
    );
  }
  return {
    knowledgeRoot: roots.knowledgeRoot as Digest,
    semanticRoot: roots.semanticRoot as Digest,
    stateRoot: roots.stateRoot as Digest,
    objectRoot: roots.objectRoot as Digest,
    commitDigest: roots.commitDigest as Digest,
  };
}

export function openComposedSession(
  record: unknown,
  material: CompositionVerifyOptions = {}
): ComposedSession {
  const snapMaterial = snapshotVerifyOptions(material);
  let parsed: CompositionRecord;
  try {
    parsed = parseCompositionRecord(record);
  } catch (error) {
    if (isCompositionError(error)) throw error;
    throw new CompositionError(
      'COMPOSITION_INVALID',
      safeErrorMessage(error, 'Composition record is invalid.'),
      undefined,
      error
    );
  }
  const verified = verifyCompositionRecord(parsed, snapMaterial);
  if (!verified.ok) {
    throw new CompositionError(
      verified.code,
      `Composition did not verify: ${verified.code}.`,
      safeErrorPath(verified.path)
    );
  }
  const statusByAlias = new Map(
    verified.members.map((member) => [member.alias, member.status])
  );
  return {
    compositionRoot: parsed.compositionRoot,
    host: parsed.host,
    ...(snapMaterial.hostBytes ? { hostBytes: snapMaterial.hostBytes } : {}),
    availability: parsed.availability,
    record: parsed,
    members: parsed.members.map((member) => ({
      alias: member.alias,
      kind: member.kind,
      status: statusByAlias.get(member.alias) ?? 'digest-bound',
    })),
    material:
      snapMaterial.members ??
      (Object.create(null) as Record<string, MemberMaterial>),
  };
}

export function queryComposedSession(
  session: ComposedSession,
  input: ComposedQueryInput
): ComposedQueryResult {
  if (!isPlainObject(session)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed session is malformed.',
      'session'
    );
  }
  const record = readOwnField(
    session,
    'record',
    'COMPOSITION_INVALID',
    'Composed session is malformed.',
    'session'
  );
  if (!isPlainObject(record)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed session is malformed.',
      'session'
    );
  }
  const rawMembers = snapshotDenseArray(
    readOwnField(
      record,
      'members',
      'COMPOSITION_INVALID',
      'Composed session is malformed.',
      'session'
    ),
    MAX_COMPOSITION_MEMBERS,
    'COMPOSITION_INVALID',
    'Composed session is malformed.',
    'session'
  );
  const compositionRoot = readOwnField(
    session,
    'compositionRoot',
    'COMPOSITION_INVALID',
    'Composed session is malformed.',
    'session'
  ) as Digest;
  const material = readOwnField(
    session,
    'material',
    'COMPOSITION_INVALID',
    'Composed session is malformed.',
    'session'
  ) as Record<string, MemberMaterial> | undefined;
  const members: Array<{ alias: string; kind: MemberKind }> = [];
  for (const item of rawMembers) {
    if (!isPlainObject(item)) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        'Composed session is malformed.',
        'session'
      );
    }
    defineOwnField(members, members.length, {
      alias: readOwnField(
        item,
        'alias',
        'COMPOSITION_INVALID',
        'Composed session is malformed.',
        'session'
      ) as string,
      kind: readOwnField(
        item,
        'kind',
        'COMPOSITION_INVALID',
        'Composed session is malformed.',
        'session'
      ) as MemberKind,
    });
  }
  if (!isPlainObject(input)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'A composed query input must be an object.',
      'query'
    );
  }
  const rawEql = readOwnField(
    input,
    'eql',
    'COMPOSITION_INVALID',
    'A composed query input must be an object.',
    'query'
  );
  const rawQuestion = readOwnField(
    input,
    'question',
    'COMPOSITION_INVALID',
    'A composed query input must be an object.',
    'query'
  );
  const rawPrincipal = readOwnField(
    input,
    'principal',
    'COMPOSITION_POLICY_INVALID',
    'Composed query principal must be a non-empty string.',
    'query'
  );
  const rawPolicy = readOwnField(
    input,
    'policy',
    'COMPOSITION_POLICY_INVALID',
    'Composed query policy is invalid.',
    'query'
  );
  const rawRequirePolicy = readOwnField(
    input,
    'requirePolicy',
    'COMPOSITION_INVALID',
    'A composed query input must be an object.',
    'query'
  );
  const rawRequireQueryable = readOwnField(
    input,
    'requireQueryable',
    'COMPOSITION_INVALID',
    'A composed query input must be an object.',
    'query'
  );
  if (rawEql !== undefined && (typeof rawEql !== 'string' || !rawEql.trim())) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed query eql must be a non-empty string.',
      'query'
    );
  }
  if (
    rawQuestion !== undefined &&
    (typeof rawQuestion !== 'string' || !rawQuestion.trim())
  ) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed query question must be a non-empty string.',
      'query'
    );
  }
  if (rawRequirePolicy !== undefined && typeof rawRequirePolicy !== 'boolean') {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed query requirePolicy must be a boolean.',
      'query'
    );
  }
  if (
    rawRequireQueryable !== undefined &&
    typeof rawRequireQueryable !== 'boolean'
  ) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed query requireQueryable must be a boolean.',
      'query'
    );
  }
  if (
    rawPrincipal !== undefined &&
    (typeof rawPrincipal !== 'string' || !rawPrincipal.trim())
  ) {
    throw new CompositionError(
      'COMPOSITION_POLICY_INVALID',
      'Composed query principal must be a non-empty string.',
      'query'
    );
  }
  const eql =
    typeof rawEql === 'string' && rawEql.length > 0 ? rawEql : undefined;
  const question =
    typeof rawQuestion === 'string' && rawQuestion.length > 0
      ? rawQuestion
      : undefined;
  if (!eql && !question) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'A composed query needs eql or question.',
      'query'
    );
  }
  const snapInput: ComposedQueryInput = {
    ...(eql !== undefined ? { eql } : {}),
    ...(question !== undefined ? { question } : {}),
    ...(rawPrincipal !== undefined ? { principal: rawPrincipal } : {}),
    ...(rawPolicy !== undefined
      ? { policy: rawPolicy as KnowledgePolicyV1 }
      : {}),
    ...(rawRequirePolicy !== undefined
      ? { requirePolicy: rawRequirePolicy }
      : {}),
    ...(rawRequireQueryable !== undefined
      ? { requireQueryable: rawRequireQueryable }
      : {}),
  };
  const results: ComposedQueryMemberResult[] = [];
  for (const member of members) {
    defineOwnField(
      results,
      results.length,
      queryMember(material, member.alias, member.kind, eql, question, snapInput)
    );
  }
  return { compositionRoot, results };
}

export function evaluateComposedKar(
  session: ComposedSession,
  input: { alias: string; proposition: string; plan: unknown }
): { compositionRoot: Digest; alias: string; evaluation: KarEvaluation } {
  if (!isPlainObject(session)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed session is malformed.',
      'session'
    );
  }
  const record = readOwnField(
    session,
    'record',
    'COMPOSITION_INVALID',
    'Composed session is malformed.',
    'session'
  );
  if (!isPlainObject(record)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composed session is malformed.',
      'session'
    );
  }
  const rawMembers = snapshotDenseArray(
    readOwnField(
      record,
      'members',
      'COMPOSITION_INVALID',
      'Composed session is malformed.',
      'session'
    ),
    MAX_COMPOSITION_MEMBERS,
    'COMPOSITION_INVALID',
    'Composed session is malformed.',
    'session'
  );
  const compositionRoot = readOwnField(
    session,
    'compositionRoot',
    'COMPOSITION_INVALID',
    'Composed session is malformed.',
    'session'
  ) as Digest;
  const material = readOwnField(
    session,
    'material',
    'COMPOSITION_INVALID',
    'Composed session is malformed.',
    'session'
  ) as Record<string, MemberMaterial> | undefined;
  const rawHostBytes = readOwnField(
    session,
    'hostBytes',
    'COMPOSITION_INVALID',
    'Composed session is malformed.',
    'session'
  );
  if (!isPlainObject(input)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'KAR evaluation input must be an object.',
      'kar'
    );
  }
  const alias = readOwnField(
    input,
    'alias',
    'COMPOSITION_INVALID',
    'KAR evaluation input must be an object.',
    'kar'
  );
  const proposition = readOwnField(
    input,
    'proposition',
    'COMPOSITION_INVALID',
    'KAR evaluation input must be an object.',
    'kar'
  );
  const plan = readOwnField(
    input,
    'plan',
    'COMPOSITION_INVALID',
    'KAR evaluation input must be an object.',
    'kar'
  );
  if (typeof alias !== 'string' || !alias) {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      'Alias is not a KAR sidecar.',
      ''
    );
  }
  if (typeof proposition !== 'string' || !proposition.trim()) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'KAR proposition must be a non-empty string.',
      safeErrorPath(alias)
    );
  }
  let matchedMember:
    { alias: string; kind: unknown; bindsTo: unknown } | undefined;
  for (const item of rawMembers) {
    if (!isPlainObject(item)) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        'Composed session is malformed.',
        'session'
      );
    }
    const itemAlias = readOwnField(
      item,
      'alias',
      'COMPOSITION_INVALID',
      'Composed session is malformed.',
      'session'
    );
    if (!matchedMember && itemAlias === alias) {
      matchedMember = {
        alias: itemAlias,
        kind: readOwnField(
          item,
          'kind',
          'COMPOSITION_INVALID',
          'Composed session is malformed.',
          'session'
        ),
        bindsTo: readOwnField(
          item,
          'bindsTo',
          'COMPOSITION_INVALID',
          'Composed session is malformed.',
          'session'
        ),
      };
    }
  }
  if (!matchedMember || matchedMember.kind !== 'kar-sidecar') {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      'Alias is not a KAR sidecar.',
      safeErrorPath(alias)
    );
  }
  const safeAliasPath = safeErrorPath(matchedMember.alias);
  const graphBytes = bytesOf(ownMaterial(material, matchedMember.alias));
  if (!graphBytes) {
    throw new CompositionError(
      'COMPOSITION_MEMBER_MISSING',
      'KAR sidecar bytes are missing.',
      safeAliasPath
    );
  }
  const imageBytes =
    matchedMember.bindsTo === 'host'
      ? copyNonDetachedBytes(rawHostBytes)
      : typeof matchedMember.bindsTo === 'string'
        ? bytesOf(ownMaterial(material, matchedMember.bindsTo))
        : undefined;
  if (!imageBytes) {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      'KAR image bytes are missing.',
      safeAliasPath
    );
  }
  try {
    const kar = createKarSession({
      image: imageBytes,
      graph: parseGraph(graphBytes, safeAliasPath ?? 'graph'),
    });
    const evaluation = evaluateKar(kar, { proposition, plan });
    return { compositionRoot, alias: matchedMember.alias, evaluation };
  } catch (error) {
    if (isCompositionError(error)) throw error;
    if (isKarError(error)) {
      throw new CompositionError(
        'COMPOSITION_KAR_UNBOUND',
        safeErrorMessage(error, 'KAR evaluation failed.'),
        safeAliasPath,
        error
      );
    }
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      safeErrorMessage(error, 'KAR evaluation failed.'),
      safeAliasPath,
      error
    );
  }
}

function queryMember(
  material: Record<string, MemberMaterial> | undefined,
  alias: string,
  kind: MemberKind,
  eql: string | undefined,
  question: string | undefined,
  input: ComposedQueryInput
): ComposedQueryMemberResult {
  const bytes = bytesOf(ownMaterial(material, alias));
  if (kind === 'v5-image' && eql && bytes) {
    return queryImage(alias, bytes, eql, input);
  }
  if (kind === 'v4-pack' && question && bytes) {
    return queryPack(alias, bytes, question);
  }
  if (input.requireQueryable) {
    const safeAliasPath = safeErrorPath(alias);
    throw new CompositionError(
      'COMPOSITION_NOT_QUERYABLE',
      `${safeAliasPath ?? 'member'} cannot answer this query.`,
      safeAliasPath
    );
  }
  return { alias, kind, status: 'not-queryable' };
}

function queryImage(
  alias: string,
  bytes: Uint8Array,
  eql: string,
  input: ComposedQueryInput
): ComposedQueryMemberResult {
  const safeAliasPath = safeErrorPath(alias);
  try {
    const result = queryKnowledgeImageV5(bytes, eql);
    const row: ComposedQueryMemberResult = {
      alias,
      kind: 'v5-image',
      status: 'queried',
      planRoot: result.planRoot,
      resultRoot: result.resultRoot,
      hits: result.hits,
    };
    if (input.requirePolicy) {
      if (!isPlainObject(input.policy) || !input.principal) {
        throw new CompositionError(
          'COMPOSITION_POLICY_INVALID',
          'requirePolicy needs a policy and a principal.',
          safeAliasPath
        );
      }
      let authorization: ReturnType<typeof evaluateKnowledgeQueryPolicyV5>;
      try {
        authorization = evaluateKnowledgeQueryPolicyV5(
          bytes,
          result,
          input.policy as KnowledgePolicyV1,
          input.principal,
          'query'
        );
      } catch (error) {
        if (isCompositionError(error)) throw error;
        throw new CompositionError(
          'COMPOSITION_POLICY_INVALID',
          safeErrorMessage(error, 'Policy evaluation failed.'),
          safeAliasPath,
          error
        );
      }
      if (authorization.decision !== 'allow') {
        throw new CompositionError(
          'COMPOSITION_POLICY_DENIED',
          `Policy decision for ${safeAliasPath ?? 'member'} is ${authorization.decision}.`,
          safeAliasPath
        );
      }
      defineOwnField(row, 'authorizationRoot', authorization.authorizationRoot);
    }
    return row;
  } catch (error) {
    if (isCompositionError(error)) throw error;
    throw new CompositionError(
      'COMPOSITION_INVALID',
      safeErrorMessage(error, 'Composed image query failed.'),
      safeAliasPath,
      error
    );
  }
}

function queryPack(
  alias: string,
  bytes: Uint8Array,
  question: string
): ComposedQueryMemberResult {
  const safeAliasPath = safeErrorPath(alias);
  try {
    const owned = new Uint8Array(bytes.byteLength);
    owned.set(bytes);
    const pack = mountPackFromBuffer(owned.buffer);
    const hits = query(pack, question);
    return { alias, kind: 'v4-pack', status: 'queried', hits };
  } catch (error) {
    if (isCompositionError(error)) throw error;
    throw new CompositionError(
      'COMPOSITION_INVALID',
      safeErrorMessage(error, 'Composed pack query failed.'),
      safeAliasPath,
      error
    );
  }
}

function snapshotVerifyOptions(material: unknown): CompositionVerifyOptions {
  if (!isPlainObject(material)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composition material options must be an object.',
      'material'
    );
  }
  const out: CompositionVerifyOptions = {};
  const rawHostBytes = readOwnField(
    material,
    'hostBytes',
    'COMPOSITION_INVALID',
    'Composition material options must be an object.',
    'material'
  );
  if (rawHostBytes !== undefined) {
    const copied = copyNonDetachedBytes(rawHostBytes);
    if (!copied) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        'Composition hostBytes must be a non-detached Uint8Array.',
        'host'
      );
    }
    defineOwnField(out, 'hostBytes', copied);
  }
  const rawMembers = readOwnField(
    material,
    'members',
    'COMPOSITION_INVALID',
    'Composition material options must be an object.',
    'material'
  );
  if (rawMembers !== undefined) {
    defineOwnField(out, 'members', snapshotMembersMap(rawMembers, 'members'));
  }
  const rawNested = readOwnField(
    material,
    'nested',
    'COMPOSITION_INVALID',
    'Composition material options must be an object.',
    'material'
  );
  if (rawNested !== undefined) {
    if (!isPlainObject(rawNested)) {
      throw new CompositionError(
        'COMPOSITION_INVALID',
        'Composition nested material must be an object.',
        'nested'
      );
    }
    const nestedOut = Object.create(null) as NonNullable<
      CompositionVerifyOptions['nested']
    >;
    const nestedKeys = readKeysSafe(
      rawNested,
      'COMPOSITION_INVALID',
      'Composition nested material must be an object.',
      'nested'
    );
    for (const alias of nestedKeys) {
      const val = readOwnField(
        rawNested,
        alias,
        'COMPOSITION_INVALID',
        'Composition nested material must be an object.',
        'nested'
      );
      defineOwnField(nestedOut, alias, snapshotMemberEntry(val, alias));
    }
    defineOwnField(out, 'nested', nestedOut);
  }
  const requireMaterial = readOwnField(
    material,
    'requireMaterial',
    'COMPOSITION_INVALID',
    'Composition material options must be an object.',
    'material'
  );
  if (requireMaterial !== undefined) {
    defineOwnField(out, 'requireMaterial', requireMaterial);
  }
  const domainPackRoot = readOwnField(
    material,
    'domainPackRoot',
    'COMPOSITION_INVALID',
    'Composition material options must be an object.',
    'material'
  );
  if (domainPackRoot !== undefined) {
    defineOwnField(out, 'domainPackRoot', domainPackRoot);
  }
  const karBinder = readOwnField(
    material,
    'karBinder',
    'COMPOSITION_INVALID',
    'Composition material options must be an object.',
    'material'
  );
  if (karBinder !== undefined) {
    defineOwnField(out, 'karBinder', karBinder);
  }
  return out;
}

const activeSnapshotMembers = new Set<object>();

function snapshotMembersMap(
  rawMembers: unknown,
  path: string
): Record<string, MemberMaterial> {
  const safePath = safeErrorPath(path);
  if (!isPlainObject(rawMembers)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composition members material must be an object.',
      safePath
    );
  }
  if (activeSnapshotMembers.has(rawMembers)) {
    throw new CompositionError(
      'COMPOSITION_CYCLE',
      'Composition members material contains a cycle.',
      safePath
    );
  }
  if (activeSnapshotMembers.size >= MAX_MATERIAL_SNAPSHOT_DEPTH) {
    throw new CompositionError(
      'COMPOSITION_DEPTH_EXCEEDED',
      `Composition members material exceeds maximum depth (${MAX_MATERIAL_SNAPSHOT_DEPTH}).`,
      safePath
    );
  }
  activeSnapshotMembers.add(rawMembers);
  try {
    const out = Object.create(null) as Record<string, MemberMaterial>;
    const aliases = readKeysSafe(
      rawMembers,
      'COMPOSITION_INVALID',
      'Composition members material must be an object.',
      safePath
    );
    for (const alias of aliases) {
      const val = readOwnField(
        rawMembers,
        alias,
        'COMPOSITION_INVALID',
        'Composition member material must be an object.',
        alias
      );
      defineOwnField(out, alias, snapshotMemberEntry(val, alias));
    }
    return out;
  } finally {
    activeSnapshotMembers.delete(rawMembers);
  }
}

function snapshotMemberEntry(entry: unknown, path: string): MemberMaterial {
  const safePath = safeErrorPath(path);
  if (!isPlainObject(entry)) {
    throw new CompositionError(
      'COMPOSITION_INVALID',
      'Composition member material must be an object.',
      safePath
    );
  }
  const out: Record<string, unknown> = {};
  const keys = readKeysSafe(
    entry,
    'COMPOSITION_INVALID',
    'Composition member material must be an object.',
    safePath
  );
  for (const key of keys) {
    const val = readOwnField(
      entry,
      key,
      'COMPOSITION_INVALID',
      'Composition member material must be an object.',
      safePath
    );
    if (key === 'bytes' || key === 'hostBytes' || key === 'parentBytes') {
      if (val !== undefined) {
        const copied = copyNonDetachedBytes(val);
        if (!copied) {
          throw new CompositionError(
            'COMPOSITION_INVALID',
            `Composition ${key} must be a non-detached Uint8Array.`,
            safePath
          );
        }
        defineOwnField(out, key, copied);
      }
    } else if (key === 'members' && val !== undefined) {
      defineOwnField(out, key, snapshotMembersMap(val, path));
    } else if (key === 'files' && safeIsArray(val)) {
      const filesItems = snapshotDenseArray(
        val,
        MAX_COMPOSITION_FILES,
        'COMPOSITION_INVALID',
        'Composition file entry is malformed.',
        safePath
      );
      const filesCopy: { path: string; bytes: Uint8Array }[] = [];
      for (const fileEntry of filesItems) {
        if (!isPlainObject(fileEntry)) {
          throw new CompositionError(
            'COMPOSITION_INVALID',
            'Composition file entry is malformed.',
            safePath
          );
        }
        const fPath = readOwnField(
          fileEntry,
          'path',
          'COMPOSITION_INVALID',
          'Composition file entry is malformed.',
          safePath
        );
        const fBytes = copyNonDetachedBytes(
          readOwnField(
            fileEntry,
            'bytes',
            'COMPOSITION_INVALID',
            'Composition file entry is malformed.',
            safePath
          )
        );
        if (typeof fPath !== 'string' || !fBytes) {
          throw new CompositionError(
            'COMPOSITION_INVALID',
            'Composition file entry is malformed.',
            safePath
          );
        }
        defineOwnField(filesCopy, filesCopy.length, {
          path: fPath,
          bytes: fBytes,
        });
      }
      defineOwnField(out, key, filesCopy);
    } else {
      defineOwnField(out, key, val);
    }
  }
  return out as unknown as MemberMaterial;
}

function ownMaterial(
  material: Record<string, MemberMaterial> | undefined,
  alias: string
): MemberMaterial | undefined {
  if (!material || typeof material !== 'object') return undefined;
  try {
    if (ARRAY_IS_ARRAY(material) || !hasOwn(material, alias)) {
      return undefined;
    }
    return material[alias];
  } catch {
    return undefined;
  }
}

function bytesOf(material: MemberMaterial | undefined): Uint8Array | undefined {
  if (!isPlainObject(material)) return undefined;
  try {
    const rec = material as Record<string, unknown>;
    return copyNonDetachedBytes(hasOwn(rec, 'bytes') ? rec.bytes : undefined);
  } catch {
    return undefined;
  }
}

function parseGraph(bytes: Uint8Array, path: string): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (error) {
    throw new CompositionError(
      'COMPOSITION_KAR_UNBOUND',
      'KAR sidecar is not valid UTF-8 JSON.',
      safeErrorPath(path),
      error
    );
  }
}
