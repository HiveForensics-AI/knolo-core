import { withPolicyReason } from './policy_problem.js';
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
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_REGISTRY_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(ERROR_STACK, value)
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

function snapshotPolicy(policy: KnowledgePolicyV1): KnowledgePolicyV1 {
  if (!isPlainRecord(policy)) {
    throw new Error('Malformed V5 knowledge policy.');
  }
  const policyRecord = policy as Record<string, unknown>;
  const rawRules = ownField(policyRecord, 'rules');
  let rules: Record<string, unknown>[] | undefined;
  if (rawRules !== undefined) {
    if (!Array.isArray(rawRules)) {
      throw new Error('Malformed V5 knowledge policy.');
    }
    rules = [];
    for (let i = 0; i < rawRules.length; i += 1) {
      if (!hasOwn(rawRules, i)) {
        throw new Error('Malformed V5 knowledge policy.');
      }
      const entry = rawRules[i];
      if (!isPlainRecord(entry)) {
        throw new Error('Malformed V5 knowledge policy.');
      }
      const rule: Record<string, unknown> = {};
      for (const key of Object.keys(entry)) {
        Object.defineProperty(rule, key, {
          configurable: true,
          enumerable: true,
          value: entry[key],
          writable: true,
        });
      }
      rules.push(rule);
    }
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(policyRecord)) {
    Object.defineProperty(out, key, {
      configurable: true,
      enumerable: true,
      value: key === 'rules' ? rules : policyRecord[key],
      writable: true,
    });
  }
  return out as unknown as KnowledgePolicyV1;
}

export function evaluateKnowledgeQueryPolicyV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV1,
  policy: KnowledgePolicyV1,
  principal: string,
  action: KnowledgePolicyActionV1 = 'query',
): KnowledgeAuthorizationResultV1 {
  const image = isKnowledgeImage(input) ? input : mountKnowledgeImageV5(input);
  if (!principal || typeof principal !== 'string') throw new Error('V5 authorization principal must be non-empty.');
  if (action !== 'query' && action !== 'read') throw new Error('Unsupported V5 authorization action.');
  const policySnapshot = withPolicyReason(policy, () => snapshotPolicy(policy));
  verifyKnowledgeQueryResultV5(image, queryResult);
  const policyRoot = knowledgePolicyRootV5(policySnapshot);
  if (policyRoot !== image.commit.policyRoot) throw new Error('V5 policy root does not match the committed image.');

  const allowedHits: KnowledgeQueryHitV1[] = [];
  const deniedHits: KnowledgeQueryHitV1[] = [];
  for (const hit of queryResult.hits) {
    if (authorizeHit(hit, policySnapshot, principal, action)) allowedHits.push(hit);
    else deniedHits.push(hit);
  }
  const decision: KnowledgeAuthorizationDecisionV1 = deniedHits.length === 0 ? 'allow' : allowedHits.length === 0 ? 'deny' : 'partial';
  const authorizationRoot = digestDomain('authorization', canonicalCbor({
    action,
    allowedObjectIds: allowedHits.map((hit) => hit.objectId),
    decision,
    deniedObjectIds: deniedHits.map((hit) => hit.objectId),
    planRoot: queryResult.planRoot,
    policyRoot,
    principal,
    stateRoot: image.stateRoot,
  } as unknown as CborValue));
  return { version: 1, stateRoot: image.stateRoot, policyRoot, planRoot: queryResult.planRoot, principal, action, decision, allowedHits, deniedHits, authorizationRoot };
}

export function verifyKnowledgeAuthorizationResultV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV1,
  policy: KnowledgePolicyV1,
  result: KnowledgeAuthorizationResultV1,
): void {
  if (!isPlainRecord(result)) {
    throw new Error('Malformed V5 authorization result.');
  }
  const principal = ownField(result, 'principal') as string;
  const action = ownField(result, 'action') as KnowledgePolicyActionV1;
  const expected = evaluateKnowledgeQueryPolicyV5(input, queryResult, policy, principal, action);
  // Compare canonical bytes, so a result that was re-serialized with another key order still verifies.
  if (!sameBytes(authorizationBytes(expected), authorizationBytes(snapshotPlainTree(result)))) {
    throw new Error('V5 authorization result root mismatch.');
  }
}

// Undefined fields count as absent, as they do in JSON and in verifyKnowledgeQueryResultV5.
function authorizationBytes(value: unknown): Uint8Array {
  const omitUndefined = (entry: unknown): CborValue => {
    if (Array.isArray(entry)) return entry.map(omitUndefined);
    if (!entry || typeof entry !== 'object') return entry as CborValue;
    const out: { [key: string]: CborValue } = Object.create(null);
    for (const [key, child] of Object.entries(entry)) {
      if (child !== undefined) out[key] = omitUndefined(child);
    }
    return out;
  };
  try {
    return canonicalCbor(omitUndefined(value));
  } catch {
    throw new Error('V5 authorization result root mismatch.');
  }
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

function snapshotPlainTree(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) throw new Error('Malformed V5 authorization result.');
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      for (let i = 0; i < value.length; i += 1) {
        if (!hasOwn(value, i)) throw new Error('Malformed V5 authorization result.');
        out.push(snapshotPlainTree(value[i], seen));
      }
      return out;
    }
    if (!isPlainRecord(value)) {
      throw new Error('Malformed V5 authorization result.');
    }
    if (hasOwn(value, 'toJSON')) {
      throw new Error('Malformed V5 authorization result.');
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      Object.defineProperty(out, key, {
        configurable: true,
        enumerable: true,
        value: snapshotPlainTree(value[key], seen),
        writable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function authorizeHit(hit: KnowledgeQueryHitV1, policy: KnowledgePolicyV1, principal: string, action: KnowledgePolicyActionV1): boolean {
  const matches = (policy.rules ?? []).filter((rule) => rule.action === action && (rule.principal === undefined || rule.principal === principal) && (rule.kind === undefined || rule.kind.toLowerCase() === hit.kind));
  if (matches.some((rule) => rule.effect === 'deny')) return false;
  if (matches.some((rule) => rule.effect === 'allow')) return true;
  return policy.default === 'allow';
}

function isKnowledgeImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): input is KnowledgeImageV5 {
  return isPlainRecord(input) && hasOwn(input, 'stateRoot') && hasOwn(input, 'objects');
}
