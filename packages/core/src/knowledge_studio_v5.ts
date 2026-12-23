import {
  canonicalCbor,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import {
  inspectKnowledgeRuntimeV5,
  type KnowledgeRuntimeDiagnosticsInputV1,
  type KnowledgeRuntimeDiagnosticsV1,
} from './knowledge_runtime_diagnostics_v5.js';

export type KnowledgeStudioManagementInputV1 =
  KnowledgeRuntimeDiagnosticsInputV1;

export type KnowledgeStudioManagementV1 = {
  version: 1;
  surface: 'studio-management';
  valid: true;
  readOnly: true;
  diagnostics: KnowledgeRuntimeDiagnosticsV1;
  capabilities: {
    inspectImage: true;
    verifyImage: true;
    inspectQueryIndex: boolean;
    inspectQueryHistory: boolean;
    inspectRun: boolean;
    inspectReplay: boolean;
    mutateImage: false;
  };
  managementRoot: Digest;
};

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (
  Error as ErrorConstructor & { isError?: (v: unknown) => boolean }
).isError;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength'
)?.get;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;

const MAX_SNAPSHOT_DEPTH = 64;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function hasBuiltinBrand(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(TYPED_ARRAY_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value)
  );
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return HAS_OWN.call(value, key);
}

function defineOwnDataProperty(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  let proto: object | null;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    let parent: object | null;
    try {
      parent = Object.getPrototypeOf(proto);
    } catch {
      return false;
    }
    if (parent !== null) return false;
  }
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value)) {
    return false;
  }
  if (value instanceof Error) return false;
  try {
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  if (hasBuiltinBrand(value)) return false;
  return true;
}

function snapshotManagementInput(
  input: unknown
): KnowledgeStudioManagementInputV1 {
  if (!isPlainRecord(input) || hasOwn(input, 'toJSON')) {
    throw new Error('Malformed V5 Studio management input.');
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    defineOwnDataProperty(out, key, input[key]);
  }
  return out as unknown as KnowledgeStudioManagementInputV1;
}

function snapshotPlainValue(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>()
): unknown {
  if (depth > MAX_SNAPSHOT_DEPTH) {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Malformed V5 Studio management snapshot.');
    }
    return value;
  }
  if (typeof value !== 'object') {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  if (seen.has(value)) {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      if (!Number.isSafeInteger(len) || len < 0) {
        throw new Error('Malformed V5 Studio management snapshot.');
      }
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        if (value.length !== len || !hasOwn(value, i)) {
          throw new Error('Malformed V5 Studio management snapshot.');
        }
        out.push(snapshotPlainValue(value[i], depth + 1, seen));
      }
      if (value.length !== len) {
        throw new Error('Malformed V5 Studio management snapshot.');
      }
      return out;
    }
    if (!isPlainRecord(value) || hasOwn(value, 'toJSON')) {
      throw new Error('Malformed V5 Studio management snapshot.');
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      const fieldValue = value[key];
      if (fieldValue === undefined) {
        throw new Error('Malformed V5 Studio management snapshot.');
      }
      defineOwnDataProperty(
        out,
        key,
        snapshotPlainValue(fieldValue, depth + 1, seen)
      );
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function deepStrictEqualPlain(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    a === null ||
    b === null ||
    typeof a !== 'object' ||
    typeof b !== 'object'
  ) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i += 1) {
      if (!deepStrictEqualPlain(a[i], b[i])) return false;
    }
    return true;
  }
  const aKeys = Object.keys(a as Record<string, unknown>);
  const bKeys = Object.keys(b as Record<string, unknown>);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (!hasOwn(b, key)) return false;
    if (
      !deepStrictEqualPlain(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key]
      )
    ) {
      return false;
    }
  }
  return true;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function inspectKnowledgeStudioManagementV5(
  input: KnowledgeStudioManagementInputV1
): KnowledgeStudioManagementV1 {
  const inputSnapshot = snapshotManagementInput(input);
  const inputRecord = inputSnapshot as unknown as Record<string, unknown>;
  const diagnostics = inspectKnowledgeRuntimeV5(inputSnapshot);
  const body: Omit<KnowledgeStudioManagementV1, 'managementRoot'> = {
    version: 1,
    surface: 'studio-management',
    valid: true,
    readOnly: true,
    diagnostics,
    capabilities: {
      inspectImage: true,
      verifyImage: true,
      inspectQueryIndex:
        hasOwn(inputRecord, 'queryIndex') &&
        inputRecord.queryIndex !== undefined,
      inspectQueryHistory:
        hasOwn(inputRecord, 'queryHistory') &&
        inputRecord.queryHistory !== undefined,
      inspectRun: hasOwn(inputRecord, 'run') && inputRecord.run !== undefined,
      inspectReplay:
        hasOwn(inputRecord, 'replayState') &&
        inputRecord.replayState !== undefined,
      mutateImage: false,
    },
  };
  return { ...body, managementRoot: managementRoot(body) };
}

export function verifyKnowledgeStudioManagementV5(
  input: KnowledgeStudioManagementInputV1,
  snapshot: KnowledgeStudioManagementV1
): void {
  const snapValue = snapshotPlainValue(snapshot);
  if (!isPlainRecord(snapValue)) {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  if (
    snapValue.version !== 1 ||
    snapValue.surface !== 'studio-management' ||
    snapValue.valid !== true ||
    snapValue.readOnly !== true ||
    typeof snapValue.managementRoot !== 'string' ||
    !isPlainRecord(snapValue.diagnostics) ||
    !isPlainRecord(snapValue.capabilities)
  ) {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  const snapshotCopy = snapValue as unknown as KnowledgeStudioManagementV1;
  const expected = inspectKnowledgeStudioManagementV5(input);
  if (
    managementRoot(snapshotCopy) !== snapshotCopy.managementRoot ||
    !deepStrictEqualPlain(expected, snapshotCopy) ||
    !bytesEqual(
      canonicalCbor(expected as unknown as CborValue),
      canonicalCbor(snapshotCopy as unknown as CborValue)
    )
  ) {
    throw new Error('V5 Studio management root mismatch.');
  }
}

function managementRoot(
  snapshot:
    | Omit<KnowledgeStudioManagementV1, 'managementRoot'>
    | KnowledgeStudioManagementV1
): Digest {
  const body: Record<string, unknown> = {};
  for (const key of Object.keys(snapshot)) {
    if (key === 'managementRoot') continue;
    defineOwnDataProperty(
      body,
      key,
      (snapshot as unknown as Record<string, unknown>)[key]
    );
  }
  return digestDomain(
    'studio-management',
    canonicalCbor(body as unknown as CborValue)
  );
}
