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

const VALID_OPERATIONS = new Set<KnowledgeAuthorizedOperationV1>([
  'commit',
  'merge',
  'policy',
  'authority',
  'sync',
]);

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
    throw new Error(
      'V5 authorized operation boundary is required. boundary must be an object with authorize and audit functions.'
    );
  }
  const authorize = boundary.authorize;
  const audit = boundary.audit;
  if (typeof authorize !== 'function') {
    throw new Error(
      'V5 authorized operation boundary is required. boundary.authorize must be a function.'
    );
  }
  if (typeof audit !== 'function') {
    throw new Error(
      'V5 authorized operation boundary is required. boundary.audit must be a function.'
    );
  }
  if (typeof mutation !== 'function') {
    throw new Error(
      'V5 authorized operation mutation is required. mutation must be a function.'
    );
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

const TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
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
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const NOOP = () => {};

function hasExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    // not a Date
  }
  if (REGEXP_SOURCE) {
    try {
      REGEXP_SOURCE.call(value);
      return true;
    } catch {
      // not a RegExp
    }
  }
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return true;
    } catch {
      // not a Map
    }
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return true;
    } catch {
      // not a Set
    }
  }
  try {
    WEAK_MAP_HAS.call(value as WeakMap<object, unknown>, value);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    WEAK_SET_HAS.call(value as WeakSet<object>, value);
    return true;
  } catch {
    // not a WeakSet
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    // not a Promise
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Boolean
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Number
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed String
  }
  const weak = globalThis as unknown as {
    WeakRef?: { prototype: { deref: () => unknown } };
    FinalizationRegistry?: {
      prototype: { unregister: (token: object) => boolean };
    };
  };
  try {
    weak.WeakRef!.prototype.deref.call(value);
    return true;
  } catch {
    // not a WeakRef
  }
  try {
    weak.FinalizationRegistry!.prototype.unregister.call(value, {});
    return true;
  } catch {
    // not a FinalizationRegistry
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    return TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return false;
  }
  let proto: unknown;
  try {
    if (Array.isArray(value)) return false;
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  return !hasExoticBrand(value);
}

function hasOwn(obj: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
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

function childPath(base: string, key: string): string {
  return /^[A-Za-z_$][\w$]{0,63}$/.test(key)
    ? `${base}.${key}`
    : `${base}[${JSON.stringify(key.slice(0, 64))}]`;
}

function snapshotRequest(request: unknown): RequestSnapshot {
  if (!isPlainObject(request)) {
    throw new Error(
      'V5 authorized operation request is required. request must be a plain object.'
    );
  }
  const snapshot: Record<string, unknown> = {};
  for (const key of Object.keys(request)) {
    defineOwnDataProperty(snapshot, key, request[key]);
  }
  const actor = hasOwn(snapshot, 'actor') ? snapshot.actor : undefined;
  if (typeof actor !== 'string' || !actor.trim()) {
    throw new Error(
      'V5 authorized operation actor is required. request.actor must be a non-empty string.'
    );
  }
  const operation = hasOwn(snapshot, 'operation')
    ? snapshot.operation
    : undefined;
  if (
    typeof operation !== 'string' ||
    !VALID_OPERATIONS.has(operation as KnowledgeAuthorizedOperationV1)
  ) {
    throw new Error(
      'V5 authorized operation kind is invalid. request.operation must be "commit", "merge", "policy", "authority", or "sync".'
    );
  }
  const stateRoot = hasOwn(snapshot, 'stateRoot')
    ? snapshot.stateRoot
    : undefined;
  if (
    stateRoot !== undefined &&
    (typeof stateRoot !== 'string' || !stateRoot.trim())
  ) {
    throw new Error(
      'V5 authorized operation stateRoot must be a string. request.stateRoot must be a non-empty string when provided.'
    );
  }
  const planRoot = hasOwn(snapshot, 'planRoot') ? snapshot.planRoot : undefined;
  if (
    planRoot !== undefined &&
    (typeof planRoot !== 'string' || !planRoot.trim())
  ) {
    throw new Error(
      'V5 authorized operation planRoot must be a string. request.planRoot must be a non-empty string when provided.'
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
    throw new Error(
      'V5 authorized operation details must be a record. request.details must be a plain object.'
    );
  }
  const snapshot: Record<string, string> = {};
  for (const key of Object.keys(rawDetails)) {
    const value = rawDetails[key];
    if (!key) {
      throw new Error(
        'V5 authorized operation details must contain string values. request.details keys must be non-empty strings.'
      );
    }
    if (typeof value !== 'string') {
      throw new Error(
        `V5 authorized operation details must contain string values. ${childPath('request.details', key)} must be a string.`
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
