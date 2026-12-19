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
  if (
    !boundary ||
    typeof boundary !== 'object' ||
    typeof boundary.authorize !== 'function' ||
    typeof boundary.audit !== 'function'
  ) {
    throw new Error('V5 authorized operation boundary is required.');
  }
  if (typeof mutation !== 'function') {
    throw new Error('V5 authorized operation mutation is required.');
  }
  const snapshot = validateAndSnapshotRequest(request);
  const allowed =
    boundary.authorize({
      ...snapshot,
      details: copyDetails(snapshot.details),
    }) === true;
  boundary.audit({
    ...snapshot,
    details: copyDetails(snapshot.details),
    allowed,
  });
  if (!allowed) {
    throw new Error(`V5 ${snapshot.operation} operation authorization denied.`);
  }
  return mutation();
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownProperty(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function validateAndSnapshotRequest(
  request: KnowledgeAuthorizedOperationRequestV1
): KnowledgeAuthorizedOperationRequestV1 {
  if (!isPlainRecord(request)) {
    throw new Error('V5 authorized operation request is required.');
  }
  const actor = ownProperty(request, 'actor');
  if (typeof actor !== 'string' || !actor.trim()) {
    throw new Error('V5 authorized operation actor is required.');
  }
  const operation = ownProperty(request, 'operation');
  if (
    typeof operation !== 'string' ||
    !['commit', 'merge', 'policy', 'authority', 'sync'].includes(operation)
  ) {
    throw new Error('V5 authorized operation kind is invalid.');
  }
  const stateRoot = ownProperty(request, 'stateRoot');
  if (
    stateRoot !== undefined &&
    (typeof stateRoot !== 'string' || !stateRoot.trim())
  ) {
    throw new Error('V5 authorized operation stateRoot must be a string.');
  }
  const planRoot = ownProperty(request, 'planRoot');
  if (
    planRoot !== undefined &&
    (typeof planRoot !== 'string' || !planRoot.trim())
  ) {
    throw new Error('V5 authorized operation planRoot must be a string.');
  }
  const details = ownProperty(request, 'details');
  let snapshotDetails: Readonly<Record<string, string>> | undefined;
  if (details !== undefined) {
    if (!isPlainRecord(details)) {
      throw new Error('V5 authorized operation details must be a record.');
    }
    const copied: Record<string, string> = {};
    for (const [key, value] of Object.entries(details)) {
      if (!key || typeof value !== 'string') {
        throw new Error(
          'V5 authorized operation details must contain string values.'
        );
      }
      Object.defineProperty(copied, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    snapshotDetails = copied;
  }
  const snapshot: KnowledgeAuthorizedOperationRequestV1 = {
    operation: operation as KnowledgeAuthorizedOperationV1,
    actor,
  };
  if (stateRoot !== undefined) snapshot.stateRoot = stateRoot as Digest;
  if (planRoot !== undefined) snapshot.planRoot = planRoot as Digest;
  if (snapshotDetails !== undefined) snapshot.details = snapshotDetails;
  return snapshot;
}

function copyDetails(
  details: Readonly<Record<string, string>> | undefined
): Readonly<Record<string, string>> | undefined {
  if (details === undefined) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(details)) {
    Object.defineProperty(out, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}
