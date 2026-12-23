import type { Digest } from './knowledge_image_v5.js';

export type KnowledgeAuthorizedOperationV1 =
  'commit' | 'merge' | 'policy' | 'authority' | 'sync';

export type KnowledgeAuthorizedOperationRequestV1 = {
  operation: KnowledgeAuthorizedOperationV1;
  actor: string;
  stateRoot?: Digest;
  planRoot?: Digest;
  details?: Readonly<Record<string, string>>;
};

export type KnowledgeAuthorizedOperationAuditEventV1 =
  KnowledgeAuthorizedOperationRequestV1 & {
    allowed: boolean;
  };

export type KnowledgeAuthorizedOperationBoundaryV1 = {
  authorize(request: KnowledgeAuthorizedOperationRequestV1): boolean;
  audit(event: KnowledgeAuthorizedOperationAuditEventV1): void;
};

const VALID_OPERATIONS: Readonly<Record<string, true>> = Object.freeze(
  Object.assign(Object.create(null), {
    commit: true,
    merge: true,
    policy: true,
    authority: true,
    sync: true,
  })
);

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

type RequestSnapshot = {
  request: Record<string, unknown>;
  operation: KnowledgeAuthorizedOperationV1;
  details: Record<string, string> | undefined;
};

/**
 * Gate one state-changing V5 operation at the host boundary.
 *
 * The core records the decision and only invokes the supplied mutation after
 * authorization. Policy and authority administration stay host-provided
 * handlers; this function gives those handlers the same auditable gate as
 * commits, merges, and synchronization.
 */
export function executeKnowledgeAuthorizedOperationV5<T>(
  boundary: KnowledgeAuthorizedOperationBoundaryV1,
  request: KnowledgeAuthorizedOperationRequestV1,
  mutation: () => T
): T {
  if (!boundary || typeof boundary !== 'object' || Array.isArray(boundary)) {
    throw new Error('V5 authorized operation boundary is required.');
  }
  const authorize = boundary.authorize;
  const audit = boundary.audit;
  if (typeof authorize !== 'function' || typeof audit !== 'function') {
    throw new Error('V5 authorized operation boundary is required.');
  }
  if (typeof mutation !== 'function') {
    throw new Error('V5 authorized operation mutation is required.');
  }
  const snapshot = snapshotRequest(request);
  const allowed =
    authorize.call(boundary, buildRequestPayload(snapshot)) === true;
  const auditEvent = buildRequestPayload(snapshot);
  defineOwnDataProperty(auditEvent, 'allowed', allowed);
  audit.call(boundary, auditEvent as KnowledgeAuthorizedOperationAuditEventV1);
  if (!allowed) {
    throw new Error(`V5 ${snapshot.operation} operation authorization denied.`);
  }
  return mutation();
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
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

function hasOwn(obj: object, key: PropertyKey): boolean {
  return HAS_OWN.call(obj, key);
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

function snapshotRequest(request: unknown): RequestSnapshot {
  if (!isPlainObject(request)) {
    throw new Error('V5 authorized operation request is required.');
  }
  const snapshot: Record<string, unknown> = {};
  for (const key of Object.keys(request)) {
    defineOwnDataProperty(snapshot, key, request[key]);
  }
  const actor = hasOwn(snapshot, 'actor') ? snapshot.actor : undefined;
  if (typeof actor !== 'string' || !actor.trim()) {
    throw new Error('V5 authorized operation actor is required.');
  }
  const operation = hasOwn(snapshot, 'operation')
    ? snapshot.operation
    : undefined;
  if (typeof operation !== 'string' || !hasOwn(VALID_OPERATIONS, operation)) {
    throw new Error('V5 authorized operation kind is invalid.');
  }
  const stateRoot = hasOwn(snapshot, 'stateRoot')
    ? snapshot.stateRoot
    : undefined;
  if (
    stateRoot !== undefined &&
    (typeof stateRoot !== 'string' || !stateRoot.trim())
  ) {
    throw new Error(
      'V5 authorized operation stateRoot must be a non-empty string.'
    );
  }
  const planRoot = hasOwn(snapshot, 'planRoot') ? snapshot.planRoot : undefined;
  if (
    planRoot !== undefined &&
    (typeof planRoot !== 'string' || !planRoot.trim())
  ) {
    throw new Error(
      'V5 authorized operation planRoot must be a non-empty string.'
    );
  }
  const rawDetails = hasOwn(snapshot, 'details') ? snapshot.details : undefined;
  const details =
    rawDetails === undefined ? undefined : snapshotDetails(rawDetails);
  return {
    request: snapshot,
    operation: operation as KnowledgeAuthorizedOperationV1,
    details,
  };
}

function snapshotDetails(rawDetails: unknown): Record<string, string> {
  if (!isPlainObject(rawDetails)) {
    throw new Error('V5 authorized operation details must be a record.');
  }
  const snapshot: Record<string, string> = {};
  for (const key of Object.keys(rawDetails)) {
    const value = rawDetails[key];
    if (!key || typeof value !== 'string') {
      throw new Error(
        'V5 authorized operation details must contain string values.'
      );
    }
    defineOwnDataProperty(snapshot, key, value);
  }
  return snapshot;
}

function buildRequestPayload(
  snapshot: RequestSnapshot
): KnowledgeAuthorizedOperationRequestV1 {
  const payload: Record<string, unknown> = {};
  for (const key of Object.keys(snapshot.request)) {
    if (key === 'details') continue;
    defineOwnDataProperty(payload, key, snapshot.request[key]);
  }
  let detailsCopy: Record<string, string> | undefined;
  if (snapshot.details !== undefined) {
    detailsCopy = {};
    for (const key of Object.keys(snapshot.details)) {
      defineOwnDataProperty(detailsCopy, key, snapshot.details[key]);
    }
  }
  defineOwnDataProperty(payload, 'details', detailsCopy);
  return payload as KnowledgeAuthorizedOperationRequestV1;
}
