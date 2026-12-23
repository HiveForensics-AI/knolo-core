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

const EXOTIC_HAS_OWN = Object.prototype.hasOwnProperty;
const EXOTIC_TO_STRING = Object.prototype.toString;
const EXOTIC_REFLECT_APPLY = Reflect.apply;
const EXOTIC_NOOP = (): void => {};
const EXOTIC_WEAK_PROBE: object = {};
const EXOTIC_ERROR_IS_ERROR = (
  Error as { isError?: (value: unknown) => boolean }
).isError;
const EXOTIC_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [WeakMap.prototype.has, [EXOTIC_WEAK_PROBE]],
  [WeakSet.prototype.has, [EXOTIC_WEAK_PROBE]],
  [Promise.prototype.then, [EXOTIC_NOOP, EXOTIC_NOOP]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof WeakRef === 'function'
    ? ([[WeakRef.prototype.deref, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof FinalizationRegistry === 'function'
    ? ([
        [FinalizationRegistry.prototype.unregister, [EXOTIC_WEAK_PROBE]],
      ] as Array<[Function, unknown[]]>)
    : []),
];
const EXOTIC_BRAND_GETTERS: Array<(() => unknown) | undefined> = [
  Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get,
  Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get,
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined,
  Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get,
];
const EXOTIC_TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

function hasIntrinsicExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (EXOTIC_ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  try {
    if (EXOTIC_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (
      EXOTIC_REFLECT_APPLY(EXOTIC_TO_STRING, value, []) !== '[object Object]'
    ) {
      return true;
    }
  } catch {
    return true;
  }
  for (const [fn, args] of EXOTIC_BRAND_CALLS) {
    try {
      EXOTIC_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  for (const getter of EXOTIC_BRAND_GETTERS) {
    if (!getter) continue;
    try {
      EXOTIC_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  if (EXOTIC_TYPED_ARRAY_TAG) {
    try {
      if (
        EXOTIC_REFLECT_APPLY(EXOTIC_TYPED_ARRAY_TAG, value, []) !== undefined
      ) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasIntrinsicExoticBrand(value);
  } catch {
    return false;
  }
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
  if (
    typeof operation !== 'string' ||
    !VALID_OPERATIONS.has(operation as KnowledgeAuthorizedOperationV1)
  ) {
    throw new Error('V5 authorized operation kind is invalid.');
  }
  const stateRoot = hasOwn(snapshot, 'stateRoot')
    ? snapshot.stateRoot
    : undefined;
  if (
    stateRoot !== undefined &&
    (typeof stateRoot !== 'string' || !stateRoot.trim())
  ) {
    throw new Error('V5 authorized operation stateRoot must be a string.');
  }
  const planRoot = hasOwn(snapshot, 'planRoot') ? snapshot.planRoot : undefined;
  if (
    planRoot !== undefined &&
    (typeof planRoot !== 'string' || !planRoot.trim())
  ) {
    throw new Error('V5 authorized operation planRoot must be a string.');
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
