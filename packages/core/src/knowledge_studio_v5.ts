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
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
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
    )
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOwn(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: object, key: string | number): unknown {
  return hasOwn(value, key)
    ? (value as Record<string | number, unknown>)[key]
    : undefined;
}

function snapshotInput(
  input: KnowledgeStudioManagementInputV1
): KnowledgeStudioManagementInputV1 {
  if (!isPlainRecord(input)) {
    throw new Error(
      'Malformed V5 Studio management input. Input must be a plain object.'
    );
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

function childPath(base: string, key: string): string {
  return /^[A-Za-z_$][\w$]{0,63}$/.test(key)
    ? `${base}.${key}`
    : `${base}[${JSON.stringify(key.slice(0, 64))}]`;
}

function snapshotCborTree(
  value: unknown,
  seen = new WeakSet<object>(),
  path = 'snapshot'
): CborValue {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint'
  ) {
    return value as CborValue;
  }
  if (!value || typeof value !== 'object') {
    throw new Error(
      `Malformed V5 Studio management snapshot. ${path} must be a CBOR-compatible value.`
    );
  }
  if (seen.has(value)) {
    throw new Error(
      `Malformed V5 Studio management snapshot. ${path} contains a circular reference.`
    );
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out: CborValue[] = [];
      for (let i = 0; i < value.length; i += 1) {
        if (!hasOwn(value, i)) {
          throw new Error(
            `Malformed V5 Studio management snapshot. ${path}[${i}] must not be a sparse hole.`
          );
        }
        out.push(snapshotCborTree(value[i], seen, `${path}[${i}]`));
      }
      return out;
    }
    if (!isPlainRecord(value)) {
      throw new Error(
        `Malformed V5 Studio management snapshot. ${path} must be a plain object.`
      );
    }
    const out: Record<string, CborValue> = {};
    for (const key of Object.keys(value)) {
      const entry = value[key];
      const nextPath = childPath(path, key);
      if (entry === undefined) {
        throw new Error(
          `Malformed V5 Studio management snapshot. ${nextPath} must not be undefined.`
        );
      }
      Object.defineProperty(out, key, {
        configurable: true,
        enumerable: true,
        value: snapshotCborTree(entry, seen, nextPath),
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
    throw new Error(
      'Malformed V5 Studio management snapshot. Snapshot must be a plain object.'
    );
  }
  const snapped = snapshotCborTree(snapshot) as Record<string, CborValue>;
  if (ownField(snapped, 'version') !== 1) {
    throw new Error(
      'Malformed V5 Studio management snapshot. version must be 1.'
    );
  }
  if (ownField(snapped, 'surface') !== 'studio-management') {
    throw new Error(
      'Malformed V5 Studio management snapshot. surface must be "studio-management".'
    );
  }
  if (ownField(snapped, 'valid') !== true) {
    throw new Error(
      'Malformed V5 Studio management snapshot. valid must be true.'
    );
  }
  if (ownField(snapped, 'readOnly') !== true) {
    throw new Error(
      'Malformed V5 Studio management snapshot. readOnly must be true.'
    );
  }
  if (typeof ownField(snapped, 'managementRoot') !== 'string') {
    throw new Error(
      'Malformed V5 Studio management snapshot. managementRoot must be a string.'
    );
  }
  const typedSnapshot = snapped as unknown as KnowledgeStudioManagementV1;
  const expected = inspectKnowledgeStudioManagementV5(input);
  if (managementRoot(typedSnapshot) !== typedSnapshot.managementRoot) {
    throw new Error(
      'V5 Studio management root mismatch. managementRoot does not match the snapshot body.'
    );
  }
  if (
    encodeStudioManagement(expected) !== encodeStudioManagement(typedSnapshot)
  ) {
    throw new Error(
      'V5 Studio management root mismatch. Snapshot does not match the supplied input.'
    );
  }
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

function encodeStudioManagement(snapshot: KnowledgeStudioManagementV1): string {
  return Array.from(canonicalCbor(snapshot as unknown as CborValue), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}
