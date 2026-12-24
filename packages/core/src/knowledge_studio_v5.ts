import {
  canonicalCbor,
  digestBytes,
  digestDomain,
  type CborValue,
  type Digest,
} from './knowledge_image_v5.js';
import {
  inspectKnowledgeRuntimeV5,
  type KnowledgeRuntimeDiagnosticsInputV1,
  type KnowledgeRuntimeDiagnosticsV1,
} from './knowledge_runtime_diagnostics_v5.js';

const SNAPSHOT_KEYS = [
  'version',
  'surface',
  'valid',
  'readOnly',
  'diagnostics',
  'capabilities',
  'managementRoot',
] as const;

const SNAPSHOT_KEY_SET = new Set<string>(SNAPSHOT_KEYS);

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_REGISTRY_PROBE: object = {};
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;
const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (
      ArrayBuffer.isView(value) ||
      hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
      hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
      hasIntrinsicSlot(DATE_VALUE_OF, value) ||
      hasIntrinsicSlot(REGEXP_SOURCE, value) ||
      hasIntrinsicSlot(MAP_SIZE, value) ||
      hasIntrinsicSlot(SET_SIZE, value) ||
      hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
      hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
      hasIntrinsicSlot(STRING_VALUE_OF, value) ||
      hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
      hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
      hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
      hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
      hasIntrinsicSlot(PROMISE_THEN, value) ||
      hasIntrinsicSlot(ERROR_STACK, value) ||
      hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
      hasIntrinsicSlot(
        FINALIZATION_REGISTRY_UNREGISTER,
        value,
        FINALIZATION_REGISTRY_PROBE
      ) ||
      ERROR_IS_ERROR?.(value) === true ||
      hasOwn(value, Symbol.toStringTag)
    ) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return false;
    }
    return OBJECT_TO_STRING.call(value) === '[object Object]';
  } catch {
    return false;
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: object, key: PropertyKey): unknown {
  return hasOwn(value, key)
    ? (value as Record<PropertyKey, unknown>)[key]
    : undefined;
}

function snapshotInput(
  input: KnowledgeStudioManagementInputV1
): KnowledgeStudioManagementInputV1 {
  if (!isPlainRecord(input)) {
    throw new Error('Malformed V5 Studio management input.');
  }
  const record = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(record)) {
    Object.defineProperty(out, key, {
      configurable: true,
      enumerable: true,
      value: record[key],
      writable: true,
    });
  }
  return out as unknown as KnowledgeStudioManagementInputV1;
}

function snapshotCborTree(
  value: unknown,
  seen = new WeakSet<object>()
): CborValue {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value as CborValue;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw new Error('Malformed V5 Studio management snapshot.');
    }
    return value;
  }
  if (typeof value === 'bigint') {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  if (!value || typeof value !== 'object') {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  if (seen.has(value)) {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      const out: CborValue[] = [];
      for (let i = 0; i < len; i += 1) {
        if (value.length !== len || !hasOwn(value, i)) {
          throw new Error('Malformed V5 Studio management snapshot.');
        }
        out.push(snapshotCborTree(value[i], seen));
        if (value.length !== len) {
          throw new Error('Malformed V5 Studio management snapshot.');
        }
      }
      return out;
    }
    if (!isPlainRecord(value)) {
      throw new Error('Malformed V5 Studio management snapshot.');
    }
    const out: Record<string, CborValue> = {};
    for (const key of Object.keys(value)) {
      const entry = value[key];
      if (entry === undefined) {
        throw new Error('Malformed V5 Studio management snapshot.');
      }
      Object.defineProperty(out, key, {
        configurable: true,
        enumerable: true,
        value: snapshotCborTree(entry, seen),
        writable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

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

export function inspectKnowledgeStudioManagementV5(
  input: KnowledgeStudioManagementInputV1
): KnowledgeStudioManagementV1 {
  const snapped = snapshotInput(input);
  const diagnostics = inspectKnowledgeRuntimeV5(snapped);
  const body: Omit<KnowledgeStudioManagementV1, 'managementRoot'> = {
    version: 1,
    surface: 'studio-management',
    valid: true,
    readOnly: true,
    diagnostics,
    capabilities: {
      inspectImage: true,
      verifyImage: true,
      inspectQueryIndex: ownField(snapped, 'queryIndex') !== undefined,
      inspectQueryHistory: ownField(snapped, 'queryHistory') !== undefined,
      inspectRun: ownField(snapped, 'run') !== undefined,
      inspectReplay: ownField(snapped, 'replayState') !== undefined,
      mutateImage: false,
    },
  };
  return { ...body, managementRoot: managementRoot(body) };
}

export function verifyKnowledgeStudioManagementV5(
  input: KnowledgeStudioManagementInputV1,
  snapshot: KnowledgeStudioManagementV1
): void {
  if (!isPlainRecord(snapshot)) {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  const snapped = snapshotCborTree(snapshot) as Record<string, CborValue>;
  const rootDigest = ownField(snapped, 'managementRoot');
  if (
    !hasExactSnapshotKeys(snapped) ||
    ownField(snapped, 'version') !== 1 ||
    ownField(snapped, 'surface') !== 'studio-management' ||
    ownField(snapped, 'valid') !== true ||
    ownField(snapped, 'readOnly') !== true ||
    !isPlainRecord(ownField(snapped, 'diagnostics')) ||
    !isPlainRecord(ownField(snapped, 'capabilities')) ||
    typeof rootDigest !== 'string'
  ) {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  try {
    digestBytes(rootDigest);
  } catch {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  const typedSnapshot = snapped as unknown as KnowledgeStudioManagementV1;
  const expected = inspectKnowledgeStudioManagementV5(input);
  let computedRoot: Digest;
  let snapshotBytes: Uint8Array;
  try {
    computedRoot = managementRoot(typedSnapshot);
    snapshotBytes = canonicalCbor(typedSnapshot as unknown as CborValue);
  } catch {
    throw new Error('Malformed V5 Studio management snapshot.');
  }
  const expectedBytes = canonicalCbor(expected as unknown as CborValue);
  if (
    computedRoot !== typedSnapshot.managementRoot ||
    !bytesEqual(expectedBytes, snapshotBytes)
  ) {
    throw new Error('V5 Studio management root mismatch.');
  }
}

function hasExactSnapshotKeys(record: Record<string, unknown>): boolean {
  const keys = Object.keys(record);
  if (keys.length !== SNAPSHOT_KEYS.length) return false;
  for (const key of SNAPSHOT_KEYS) {
    if (!hasOwn(record, key)) return false;
  }
  for (const key of keys) {
    if (!SNAPSHOT_KEY_SET.has(key)) return false;
  }
  return true;
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function managementRoot(
  snapshot:
    | Omit<KnowledgeStudioManagementV1, 'managementRoot'>
    | KnowledgeStudioManagementV1
): Digest {
  const { managementRoot: _ignored, ...body } =
    snapshot as KnowledgeStudioManagementV1;
  return digestDomain(
    'studio-management',
    canonicalCbor(body as unknown as CborValue)
  );
}
