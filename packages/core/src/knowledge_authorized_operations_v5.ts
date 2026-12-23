const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

function isWeakRefOrFinalizationRegistry(value: object): boolean {
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, {});
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return (proto === Object.prototype || proto === null) && !isWeakRefOrFinalizationRegistry(value);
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
