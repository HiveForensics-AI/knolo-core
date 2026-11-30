import {
  canonicalCbor,
  digestDomain,
  mountKnowledgeImageV5,
  type CborValue,
  type KnowledgeImageV5,
  type KnowledgePolicyV1,
} from './knowledge_image_v5.js';
import {
  evaluateKnowledgeQueryPolicyV5,
  type KnowledgeAuthorizationResultV1,
} from './knowledge_policy_v5.js';
import {
  verifyKnowledgeQueryResultV5,
  type KnowledgeQueryResultV1,
} from './knowledge_query_v5.js';
import { sha256Hex } from './utils/sha256.js';

export const KNOLO_RECEIPT_BUNDLE_VERSION = 1;
export const KNOLO_QUERY_RECEIPT_BUNDLE_TYPE = 'openclaw-knolo-query-v1';

export type KnowledgeQueryReceiptRecordV1 = {
  version: typeof KNOLO_QUERY_RECEIPT_BUNDLE_TYPE;
  receiptId: string;
  recordDigest: string;
  createdAt: string;
  imageId: string;
  byteSha256: string;
  stateRoot: string;
  caller?: { agentId: string; runId?: string; sessionId?: string };
  query: string;
  match?: 'all' | 'any' | 'partial' | 'none';
  hitCount?: number;
  durationMs?: number;
  queryResult: KnowledgeQueryResultV1;
  authorization: KnowledgeAuthorizationResultV1;
  returned: Array<{ objectId: string; start: number; end: number }>;
};

export type KnowledgeQueryReceiptBundleV1 = {
  version: typeof KNOLO_RECEIPT_BUNDLE_VERSION;
  type: typeof KNOLO_QUERY_RECEIPT_BUNDLE_TYPE;
  receipt: KnowledgeQueryReceiptRecordV1;
  pack: {
    byteSha256: string;
    stateRoot: string;
    reference?: string;
  };
  principal: string;
  policy: KnowledgePolicyV1;
  redaction?: { caller: 'omitted' };
};

export type KnowledgeQueryReceiptBundleVerificationV1 = {
  verified: true;
  recordDigestVerified: boolean;
  redacted: boolean;
  byteSha256: string;
  stateRoot: string;
  planRoot: string;
  resultRoot: string;
  principal: string;
  decision: KnowledgeAuthorizationResultV1['decision'];
  allowedHits: number;
  deniedHits: number;
};

/**
 * Verify a portable V5 query receipt without Node APIs or local audit state.
 * The bundle carries the exact policy document because the image commits only
 * its policy root; the verifier must recompute the policy decision.
 */
export function verifyKnowledgeQueryReceiptBundleV1(
  input: unknown,
  imageBytes: ArrayBufferLike | Uint8Array
): KnowledgeQueryReceiptBundleVerificationV1 {
  assertBundleShape(input);
  const bytes =
    imageBytes instanceof Uint8Array ? imageBytes : new Uint8Array(imageBytes);
  const byteSha256 = sha256Hex(bytes);
  if (byteSha256 !== input.pack.byteSha256) {
    throw new Error('Receipt bundle image byte digest mismatch.');
  }

  const image: KnowledgeImageV5 = mountKnowledgeImageV5(bytes);
  if (image.stateRoot !== input.pack.stateRoot) {
    throw new Error('Receipt bundle image state root mismatch.');
  }

  const receipt = input.receipt;
  if (
    receipt.byteSha256 !== input.pack.byteSha256 ||
    receipt.stateRoot !== input.pack.stateRoot ||
    receipt.queryResult.stateRoot !== input.pack.stateRoot
  ) {
    throw new Error('Receipt record image pins do not match the bundle.');
  }

  const redacted = input.redaction?.caller === 'omitted';
  if (redacted && Object.prototype.hasOwnProperty.call(receipt, 'caller')) {
    throw new Error('A redacted receipt bundle must omit caller.');
  }
  if (!redacted && !receipt.caller) {
    throw new Error('Receipt caller is required unless explicitly redacted.');
  }

  let recordDigestVerified = false;
  if (!redacted) {
    const { recordDigest, ...recordBody } = receipt;
    const expected = digestDomain(
      'openclaw-query-receipt',
      canonicalCbor(recordBody as unknown as CborValue)
    );
    if (recordDigest !== expected) {
      throw new Error('Receipt record digest mismatch.');
    }
    recordDigestVerified = true;
  }

  verifyKnowledgeQueryResultV5(image, receipt.queryResult);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    receipt.queryResult,
    input.policy,
    input.principal,
    'query'
  );
  if (
    input.principal !== receipt.authorization.principal ||
    !sameCanonicalValue(authorization, receipt.authorization)
  ) {
    throw new Error('Receipt authorization does not match the pinned policy.');
  }

  if (
    receipt.hitCount !== undefined &&
    (!Number.isSafeInteger(receipt.hitCount) ||
      receipt.hitCount < 0 ||
      receipt.hitCount !== authorization.allowedHits.length)
  ) {
    throw new Error('Receipt hit count does not match authorized results.');
  }
  if (
    receipt.durationMs !== undefined &&
    (typeof receipt.durationMs !== 'number' ||
      !Number.isSafeInteger(receipt.durationMs) ||
      receipt.durationMs < 0)
  ) {
    throw new Error('Receipt duration is invalid.');
  }

  const allowedIds = new Set(
    authorization.allowedHits.map((hit) => hit.objectId)
  );
  for (const entry of receipt.returned) {
    const object = image.objects.find(
      (candidate) => candidate.id === entry.objectId
    );
    if (
      !allowedIds.has(entry.objectId) ||
      !object ||
      !Number.isSafeInteger(entry.start) ||
      !Number.isSafeInteger(entry.end) ||
      entry.start < 0 ||
      entry.end < entry.start ||
      entry.end > object.bytes.length
    ) {
      throw new Error('Receipt contains an invalid or unauthorized range.');
    }
  }

  return {
    verified: true,
    recordDigestVerified,
    redacted,
    byteSha256,
    stateRoot: image.stateRoot,
    planRoot: receipt.queryResult.planRoot,
    resultRoot: receipt.queryResult.resultRoot,
    principal: input.principal,
    decision: authorization.decision,
    allowedHits: authorization.allowedHits.length,
    deniedHits: authorization.deniedHits.length,
  };
}

function assertBundleShape(
  input: unknown
): asserts input is KnowledgeQueryReceiptBundleV1 {
  if (!isRecord(input)) throw new Error('Receipt bundle must be an object.');
  assertOnlyKeys(
    input,
    ['version', 'type', 'receipt', 'pack', 'principal', 'policy', 'redaction'],
    'Receipt bundle'
  );
  if (input.version !== KNOLO_RECEIPT_BUNDLE_VERSION) {
    throw new Error('Unsupported receipt bundle version.');
  }
  if (input.type !== KNOLO_QUERY_RECEIPT_BUNDLE_TYPE) {
    throw new Error('Unsupported receipt type.');
  }
  if (!isRecord(input.pack)) {
    throw new Error('Receipt bundle pack pins are invalid.');
  }
  assertOnlyKeys(
    input.pack,
    ['byteSha256', 'stateRoot', 'reference'],
    'Receipt bundle pack'
  );
  if (
    typeof input.pack.byteSha256 !== 'string' ||
    !/^[a-f0-9]{64}$/u.test(input.pack.byteSha256) ||
    typeof input.pack.stateRoot !== 'string' ||
    !/^sha256-[a-f0-9]{64}$/u.test(input.pack.stateRoot) ||
    (input.pack.reference !== undefined &&
      (typeof input.pack.reference !== 'string' || !input.pack.reference))
  ) {
    throw new Error('Receipt bundle pack pins are invalid.');
  }
  if (
    typeof input.principal !== 'string' ||
    !input.principal ||
    !isRecord(input.policy) ||
    !isRecord(input.receipt)
  ) {
    throw new Error('Receipt bundle contents are invalid.');
  }

  assertOnlyKeys(
    input.policy,
    ['version', 'default', 'rules'],
    'Receipt policy'
  );
  if (
    input.policy.version !== 1 ||
    (input.policy.default !== 'allow' && input.policy.default !== 'deny') ||
    (input.policy.rules !== undefined && !Array.isArray(input.policy.rules))
  ) {
    throw new Error('Receipt policy is invalid.');
  }
  for (const rule of input.policy.rules ?? []) {
    if (!isRecord(rule)) throw new Error('Receipt policy rule is invalid.');
    assertOnlyKeys(
      rule,
      ['effect', 'action', 'principal', 'kind'],
      'Receipt policy rule'
    );
    if (
      (rule.effect !== 'allow' && rule.effect !== 'deny') ||
      (rule.action !== 'query' && rule.action !== 'read') ||
      (rule.principal !== undefined &&
        (typeof rule.principal !== 'string' || !rule.principal)) ||
      (rule.kind !== undefined && (typeof rule.kind !== 'string' || !rule.kind))
    ) {
      throw new Error('Receipt policy rule is invalid.');
    }
  }

  const receipt = input.receipt;
  assertOnlyKeys(
    receipt,
    [
      'version',
      'receiptId',
      'recordDigest',
      'createdAt',
      'imageId',
      'byteSha256',
      'stateRoot',
      'caller',
      'query',
      'match',
      'hitCount',
      'durationMs',
      'queryResult',
      'authorization',
      'returned',
    ],
    'Query receipt'
  );
  if (
    receipt.version !== KNOLO_QUERY_RECEIPT_BUNDLE_TYPE ||
    typeof receipt.receiptId !== 'string' ||
    !/^qr_[a-f0-9]{24}$/u.test(receipt.receiptId) ||
    typeof receipt.recordDigest !== 'string' ||
    !/^sha256-[a-f0-9]{64}$/u.test(receipt.recordDigest) ||
    typeof receipt.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(String(receipt.createdAt))) ||
    typeof receipt.imageId !== 'string' ||
    !receipt.imageId ||
    typeof receipt.byteSha256 !== 'string' ||
    !/^[a-f0-9]{64}$/u.test(receipt.byteSha256) ||
    typeof receipt.stateRoot !== 'string' ||
    !/^sha256-[a-f0-9]{64}$/u.test(receipt.stateRoot) ||
    typeof receipt.query !== 'string' ||
    !isRecord(receipt.queryResult) ||
    !isRecord(receipt.authorization) ||
    !Array.isArray(receipt.returned)
  ) {
    throw new Error('Query receipt contents are invalid.');
  }
  if (receipt.caller !== undefined) {
    if (!isRecord(receipt.caller)) {
      throw new Error('Query receipt caller is invalid.');
    }
    assertOnlyKeys(
      receipt.caller,
      ['agentId', 'runId', 'sessionId'],
      'Receipt caller'
    );
    if (
      typeof receipt.caller.agentId !== 'string' ||
      !receipt.caller.agentId ||
      (receipt.caller.runId !== undefined &&
        (typeof receipt.caller.runId !== 'string' || !receipt.caller.runId)) ||
      (receipt.caller.sessionId !== undefined &&
        (typeof receipt.caller.sessionId !== 'string' ||
          !receipt.caller.sessionId))
    ) {
      throw new Error('Query receipt caller is invalid.');
    }
  }
  if (
    receipt.match !== undefined &&
    (typeof receipt.match !== 'string' ||
      !['all', 'any', 'partial', 'none'].includes(receipt.match))
  ) {
    throw new Error('Query receipt match value is invalid.');
  }
  if (
    receipt.hitCount !== undefined &&
    (typeof receipt.hitCount !== 'number' ||
      !Number.isSafeInteger(receipt.hitCount) ||
      receipt.hitCount < 0)
  ) {
    throw new Error('Query receipt hit count is invalid.');
  }
  if (
    receipt.durationMs !== undefined &&
    (typeof receipt.durationMs !== 'number' ||
      !Number.isSafeInteger(receipt.durationMs) ||
      receipt.durationMs < 0)
  ) {
    throw new Error('Query receipt duration is invalid.');
  }

  const queryResult = receipt.queryResult;
  assertOnlyKeys(
    queryResult,
    ['version', 'stateRoot', 'plan', 'planRoot', 'hits', 'resultRoot'],
    'Query result'
  );
  if (
    queryResult.version !== 1 ||
    typeof queryResult.stateRoot !== 'string' ||
    typeof queryResult.planRoot !== 'string' ||
    typeof queryResult.resultRoot !== 'string' ||
    !isRecord(queryResult.plan) ||
    !Array.isArray(queryResult.hits)
  ) {
    throw new Error('Query result contents are invalid.');
  }
  assertOnlyKeys(
    queryResult.plan,
    [
      'version',
      'source',
      'kind',
      'filters',
      'search',
      'limit',
      'orderBy',
      'joins',
      'textQuery',
    ],
    'Query plan'
  );
  const plan = queryResult.plan;
  if (
    plan.version !== 1 ||
    plan.source !== 'knowledge-image-v5' ||
    (plan.kind !== null && typeof plan.kind !== 'string') ||
    !Array.isArray(plan.filters) ||
    (plan.search !== null && typeof plan.search !== 'string') ||
    typeof plan.limit !== 'number' ||
    !Number.isSafeInteger(plan.limit) ||
    plan.limit < 1
  ) {
    throw new Error('Query plan contents are invalid.');
  }
  for (const filter of plan.filters) {
    if (!isRecord(filter)) throw new Error('Query plan filter is invalid.');
    assertOnlyKeys(filter, ['field', 'op', 'value'], 'Query plan filter');
    if (
      typeof filter.field !== 'string' ||
      filter.op !== '=' ||
      (!['string', 'number', 'boolean'].includes(typeof filter.value) &&
        filter.value !== null)
    ) {
      throw new Error('Query plan filter is invalid.');
    }
  }
  if (plan.orderBy !== undefined) {
    if (!isRecord(plan.orderBy))
      throw new Error('Query plan ordering is invalid.');
    assertOnlyKeys(plan.orderBy, ['field', 'direction'], 'Query plan ordering');
    if (
      typeof plan.orderBy.field !== 'string' ||
      !['asc', 'desc'].includes(String(plan.orderBy.direction))
    ) {
      throw new Error('Query plan ordering is invalid.');
    }
  }
  if (plan.joins !== undefined) {
    if (!Array.isArray(plan.joins))
      throw new Error('Query plan joins are invalid.');
    for (const join of plan.joins) {
      if (!isRecord(join)) throw new Error('Query plan join is invalid.');
      assertOnlyKeys(
        join,
        ['kind', 'leftField', 'rightField'],
        'Query plan join'
      );
      if (
        (join.kind !== null && typeof join.kind !== 'string') ||
        typeof join.leftField !== 'string' ||
        typeof join.rightField !== 'string'
      ) {
        throw new Error('Query plan join is invalid.');
      }
    }
  }
  if (plan.textQuery !== undefined) {
    if (!isRecord(plan.textQuery))
      throw new Error('Query plan text query is invalid.');
    assertOnlyKeys(
      plan.textQuery,
      ['mode', 'terms', 'rank'],
      'Query plan text query'
    );
    if (
      !['all', 'any', 'partial'].includes(String(plan.textQuery.mode)) ||
      !['id', 'relevance'].includes(String(plan.textQuery.rank)) ||
      !Array.isArray(plan.textQuery.terms)
    ) {
      throw new Error('Query plan text query is invalid.');
    }
    for (const term of plan.textQuery.terms) {
      if (!isRecord(term)) throw new Error('Query plan text term is invalid.');
      assertOnlyKeys(term, ['text', 'phrase'], 'Query plan text term');
      if (
        typeof term.text !== 'string' ||
        !term.text ||
        typeof term.phrase !== 'boolean'
      ) {
        throw new Error('Query plan text term is invalid.');
      }
    }
  }
  for (const hit of queryResult.hits) {
    if (!isRecord(hit)) throw new Error('Query result hit is invalid.');
    assertOnlyKeys(
      hit,
      ['objectId', 'kind', 'joinedObjectIds'],
      'Query result hit'
    );
  }

  const authorization = receipt.authorization;
  assertOnlyKeys(
    authorization,
    [
      'version',
      'stateRoot',
      'policyRoot',
      'planRoot',
      'principal',
      'action',
      'decision',
      'allowedHits',
      'deniedHits',
      'authorizationRoot',
    ],
    'Query authorization'
  );
  if (
    authorization.version !== 1 ||
    typeof authorization.stateRoot !== 'string' ||
    typeof authorization.policyRoot !== 'string' ||
    typeof authorization.planRoot !== 'string' ||
    typeof authorization.principal !== 'string' ||
    authorization.action !== 'query' ||
    !['allow', 'partial', 'deny'].includes(String(authorization.decision)) ||
    typeof authorization.authorizationRoot !== 'string' ||
    !Array.isArray(authorization.allowedHits) ||
    !Array.isArray(authorization.deniedHits)
  ) {
    throw new Error('Query authorization contents are invalid.');
  }

  for (const entry of receipt.returned) {
    if (!isRecord(entry))
      throw new Error('Returned evidence range is invalid.');
    assertOnlyKeys(
      entry,
      ['objectId', 'start', 'end'],
      'Returned evidence range'
    );
    if (
      typeof entry.objectId !== 'string' ||
      !/^sha256-[a-f0-9]{64}$/u.test(entry.objectId) ||
      typeof entry.start !== 'number' ||
      typeof entry.end !== 'number' ||
      !Number.isSafeInteger(entry.start) ||
      !Number.isSafeInteger(entry.end) ||
      entry.start < 0 ||
      entry.end < entry.start
    ) {
      throw new Error('Returned evidence range is invalid.');
    }
  }

  if (
    input.redaction !== undefined &&
    (!isRecord(input.redaction) ||
      input.redaction.caller !== 'omitted' ||
      Object.keys(input.redaction).length !== 1)
  ) {
    throw new Error('Receipt bundle redaction declaration is invalid.');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertOnlyKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
  label: string
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new Error(`${label} contains unsupported field: ${key}.`);
    }
  }
}

function sameCanonicalValue(a: unknown, b: unknown): boolean {
  const left = canonicalCbor(a as CborValue);
  const right = canonicalCbor(b as CborValue);
  return (
    left.length === right.length &&
    left.every((byte, index) => byte === right[index])
  );
}
