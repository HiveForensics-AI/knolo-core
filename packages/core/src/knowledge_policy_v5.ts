import {
  canonicalCbor,
  digestDomain,
  knowledgePolicyRootV5,
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
  type KnowledgePolicyV1,
} from './knowledge_image_v5.js';
import {
  defineDataV1,
  jsonTextV1,
  QUERY_PLAN_MALFORMED_V1,
  QUERY_RESULT_MALFORMED_V1,
  snapshotRecordOnceV1,
  verifyKnowledgeQueryResultV5,
  type KnowledgeQueryHitV1,
  type KnowledgeQueryResultV1,
} from './knowledge_query_v5.js';

export type KnowledgePolicyActionV1 = 'query' | 'read';
export type KnowledgeAuthorizationDecisionV1 = 'allow' | 'partial' | 'deny';
export type KnowledgeAuthorizationResultV1 = {
  version: 1;
  stateRoot: Digest;
  policyRoot: Digest;
  planRoot: Digest;
  principal: string;
  action: KnowledgePolicyActionV1;
  decision: KnowledgeAuthorizationDecisionV1;
  allowedHits: KnowledgeQueryHitV1[];
  deniedHits: KnowledgeQueryHitV1[];
  authorizationRoot: Digest;
};

export { knowledgePolicyRootV5 };

export function evaluateKnowledgeQueryPolicyV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV1,
  policy: KnowledgePolicyV1,
  principal: string,
  action: KnowledgePolicyActionV1 = 'query'
): KnowledgeAuthorizationResultV1 {
  const image = isKnowledgeImage(input) ? input : mountKnowledgeImageV5(input);
  if (!principal || typeof principal !== 'string')
    throw new Error('V5 authorization principal must be non-empty.');
  if (action !== 'query' && action !== 'read')
    throw new Error('Unsupported V5 authorization action.');
  // One snapshot of the result, taken before verification: the hits that are
  // authorized and the planRoot that is committed are the ones that were
  // verified. The caller object is not read again.
  queryResult = snapshotRecordOnceV1(queryResult, QUERY_RESULT_MALFORMED_V1, {
    role: 'result',
    planMalformed: QUERY_PLAN_MALFORMED_V1,
  }) as KnowledgeQueryResultV1;
  verifyKnowledgeQueryResultV5(image, queryResult);
  // One snapshot of the policy: the policyRoot that is checked and the rules
  // that are applied come from the same copy.
  policy = snapshotRecordOnceV1(
    policy,
    'V5 policy must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.'
  ) as KnowledgePolicyV1;
  assertPolicyRuleRecords(policy);
  const policyRoot = knowledgePolicyRootV5(policy);
  if (policyRoot !== image.commit.policyRoot)
    throw new Error('V5 policy root does not match the committed image.');

  const allowedHits: KnowledgeQueryHitV1[] = [];
  const deniedHits: KnowledgeQueryHitV1[] = [];
  // queryResult.hits passed the replay: an array of records. The lists are
  // written by index with defineProperty, so no inherited setter runs.
  const hits = queryResult.hits;
  for (let index = 0; index < hits.length; index++) {
    const hit = hits[index];
    const list = authorizeHit(hit, policy, principal, action)
      ? allowedHits
      : deniedHits;
    defineDataV1(list, `${list.length}`, hit, true);
  }
  const decision: KnowledgeAuthorizationDecisionV1 =
    deniedHits.length === 0
      ? 'allow'
      : allowedHits.length === 0
        ? 'deny'
        : 'partial';
  const authorizationRoot = digestDomain(
    'authorization',
    canonicalCbor({
      action,
      allowedObjectIds: allowedHits.map((hit) => hit.objectId),
      decision,
      deniedObjectIds: deniedHits.map((hit) => hit.objectId),
      planRoot: queryResult.planRoot,
      policyRoot,
      principal,
      stateRoot: image.stateRoot,
    } as unknown as CborValue)
  );
  return {
    version: 1,
    stateRoot: image.stateRoot,
    policyRoot,
    planRoot: queryResult.planRoot,
    principal,
    action,
    decision,
    allowedHits,
    deniedHits,
    authorizationRoot,
  };
}

export function verifyKnowledgeAuthorizationResultV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV1,
  policy: KnowledgePolicyV1,
  result: KnowledgeAuthorizationResultV1
): void {
  // One snapshot of the authorization result: principal, action and the
  // compared content come from the same copy.
  result = snapshotRecordOnceV1(
    result,
    'V5 authorization result must be a plain object whose own keys are enumerable data properties and whose accessors are rejected.'
  ) as KnowledgeAuthorizationResultV1;
  const expected = evaluateKnowledgeQueryPolicyV5(
    input,
    queryResult,
    policy,
    result.principal,
    result.action
  );
  // Compared as JSON text without toJSON lookups (jsonTextV1), so a polluted
  // toJSON cannot make two different results serialize alike.
  if (jsonTextV1(expected) !== jsonTextV1(result))
    throw new Error('V5 authorization result root mismatch.');
}

// The policy (a snapshot copy) must be a record before any of its fields is
// read, and its rules an array of records: the copy of an array keeps
// Array.prototype, and a primitive has its own prototype, so their fields
// could come from a prototype. The messages are those main gives these
// values when no prototype is polluted, except that rules of another shape
// (main: "rules is not iterable" for an object or a number) are reported as
// an invalid rule, as main reports a string. A null policy and a null rule are
// left to knowledgePolicyRootV5, which fails on them without reading a
// prototype, as on main. Internal: not exported from the package index.
const arrayIsArrayV1 = Array.isArray;
export function assertPolicyRuleRecords(policy: unknown): void {
  if (policy === null) return;
  if (typeof policy !== 'object' || arrayIsArrayV1(policy))
    throw new Error('Unsupported V5 policy.');
  const rules: unknown = (policy as KnowledgePolicyV1).rules;
  if (rules === undefined || rules === null) return;
  if (!arrayIsArrayV1(rules)) throw new Error('Invalid V5 policy rule.');
  for (let index = 0; index < rules.length; index++) {
    const rule: unknown = rules[index];
    if (rule !== null && (typeof rule !== 'object' || arrayIsArrayV1(rule)))
      throw new Error('Invalid V5 policy rule.');
  }
}

function authorizeHit(
  hit: KnowledgeQueryHitV1,
  policy: KnowledgePolicyV1,
  principal: string,
  action: KnowledgePolicyActionV1
): boolean {
  const matches = (policy.rules ?? []).filter(
    (rule) =>
      rule.action === action &&
      (rule.principal === undefined || rule.principal === principal) &&
      (rule.kind === undefined || rule.kind.toLowerCase() === hit.kind)
  );
  if (matches.some((rule) => rule.effect === 'deny')) return false;
  if (matches.some((rule) => rule.effect === 'allow')) return true;
  return policy.default === 'allow';
}

function isKnowledgeImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): input is KnowledgeImageV5 {
  return (
    typeof input === 'object' &&
    input !== null &&
    'stateRoot' in input &&
    'objects' in input
  );
}
