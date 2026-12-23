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

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (Error as ErrorConstructor & { isError?: (v: unknown) => boolean }).isError;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength',
)?.get;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get;
const WEAK_REF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function' ? FinalizationRegistry.prototype.unregister : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;

const MAX_SNAPSHOT_DEPTH = 64;

function hasIntrinsicSlot(fn: Function | undefined, value: unknown, ...args: unknown[]): boolean {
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

function hasOwn(value: object, key: PropertyKey): boolean {
  return HAS_OWN.call(value, key);
}

function defineOwnDataProperty(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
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
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value)) return false;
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

function snapshotPlainTree(
  value: unknown,
  label: string,
  depth = 0,
  seen = new WeakSet<object>(),
): unknown {
  if (depth > MAX_SNAPSHOT_DEPTH) throw new Error(label);
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(label);
    return value;
  }
  if (typeof value !== 'object') throw new Error(label);
  if (seen.has(value)) throw new Error(label);
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      if (!Number.isSafeInteger(len) || len < 0) throw new Error(label);
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        if (value.length !== len || !hasOwn(value, i)) throw new Error(label);
        out.push(snapshotPlainTree(value[i], label, depth + 1, seen));
      }
      if (value.length !== len) throw new Error(label);
      return out;
    }
    if (!isPlainRecord(value)) throw new Error(label);
    if (hasOwn(value, 'toJSON')) throw new Error(label);
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      const fieldValue = value[key];
      if (fieldValue === undefined) throw new Error(label);
      defineOwnDataProperty(out, key, snapshotPlainTree(fieldValue, label, depth + 1, seen));
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function snapshotPolicy(policy: unknown): KnowledgePolicyV1 {
  const errMsg = 'Malformed V5 knowledge policy.';
  if (!isPlainRecord(policy) || hasOwn(policy, 'toJSON')) {
    throw new Error(errMsg);
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(policy)) {
    const raw = policy[key];
    if (key === 'rules') {
      if (raw === undefined) {
        defineOwnDataProperty(out, key, undefined);
        continue;
      }
      if (!Array.isArray(raw)) throw new Error(errMsg);
      const len = raw.length;
      const rules: Record<string, unknown>[] = [];
      for (let i = 0; i < len; i += 1) {
        if (raw.length !== len || !hasOwn(raw, i)) throw new Error(errMsg);
        const entry = raw[i];
        if (!isPlainRecord(entry) || hasOwn(entry, 'toJSON')) throw new Error(errMsg);
        const rule: Record<string, unknown> = {};
        for (const ruleKey of Object.keys(entry)) {
          defineOwnDataProperty(rule, ruleKey, entry[ruleKey]);
        }
        rules.push(rule);
      }
      if (raw.length !== len) throw new Error(errMsg);
      defineOwnDataProperty(out, key, rules);
    } else {
      defineOwnDataProperty(out, key, raw);
    }
  }
  return out as unknown as KnowledgePolicyV1;
}

function snapshotQueryResult(queryResult: unknown): KnowledgeQueryResultV1 {
  const errMsg = 'Malformed V5 query result.';
  if (!isPlainRecord(queryResult) || hasOwn(queryResult, 'toJSON')) {
    throw new Error(errMsg);
  }
  return snapshotPlainTree(queryResult, errMsg) as KnowledgeQueryResultV1;
}

function deepStrictEqualPlain(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepStrictEqualPlain(a[i], b[i])) return false;
    }
    return true;
  }
  const aKeys = Object.keys(a as Record<string, unknown>);
  const bKeys = Object.keys(b as Record<string, unknown>);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (!hasOwn(b, key)) return false;
    if (!deepStrictEqualPlain((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])) {
      return false;
    }
  }
  return true;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function evaluateKnowledgeQueryPolicyV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV1,
  policy: KnowledgePolicyV1,
  principal: string,
  action: KnowledgePolicyActionV1 = 'query',
): KnowledgeAuthorizationResultV1 {
  const image = isKnowledgeImage(input) ? input : mountKnowledgeImageV5(input);
  if (typeof principal !== 'string' || principal.trim().length === 0) {
    throw new Error('V5 authorization principal must be non-empty.');
  }
  if (action !== 'query' && action !== 'read') throw new Error('Unsupported V5 authorization action.');
  const policySnapshot = snapshotPolicy(policy);
  const querySnapshot = snapshotQueryResult(queryResult);
  verifyKnowledgeQueryResultV5(image, querySnapshot);
  const policyRoot = knowledgePolicyRootV5(policySnapshot);
  if (policyRoot !== image.commit.policyRoot) throw new Error('V5 policy root does not match the committed image.');

  const allowedHits: KnowledgeQueryHitV1[] = [];
  const deniedHits: KnowledgeQueryHitV1[] = [];
  for (const hit of querySnapshot.hits) {
    if (authorizeHit(hit, policySnapshot, principal, action)) allowedHits.push(hit);
    else deniedHits.push(hit);
  }
  const decision: KnowledgeAuthorizationDecisionV1 = deniedHits.length === 0 ? 'allow' : allowedHits.length === 0 ? 'deny' : 'partial';
  const authorizationRoot = digestDomain('authorization', canonicalCbor({
    action,
    allowedObjectIds: allowedHits.map((hit) => hit.objectId),
    decision,
    deniedObjectIds: deniedHits.map((hit) => hit.objectId),
    planRoot: querySnapshot.planRoot,
    policyRoot,
    principal,
    stateRoot: image.stateRoot,
  } as unknown as CborValue));
  return { version: 1, stateRoot: image.stateRoot, policyRoot, planRoot: querySnapshot.planRoot, principal, action, decision, allowedHits, deniedHits, authorizationRoot };
}

export function verifyKnowledgeAuthorizationResultV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV1,
  policy: KnowledgePolicyV1,
  result: KnowledgeAuthorizationResultV1,
): void {
  const resultSnapshot = snapshotPlainTree(result, 'Malformed V5 authorization result.');
  if (!isPlainRecord(resultSnapshot)) {
    throw new Error('Malformed V5 authorization result.');
  }
  const principal = hasOwn(resultSnapshot, 'principal') ? (resultSnapshot.principal as string) : ('' as string);
  const action = hasOwn(resultSnapshot, 'action') ? (resultSnapshot.action as KnowledgePolicyActionV1) : ('' as KnowledgePolicyActionV1);
  const expected = evaluateKnowledgeQueryPolicyV5(input, queryResult, policy, principal, action);
  if (
    !deepStrictEqualPlain(expected, resultSnapshot) ||
    !bytesEqual(
      canonicalCbor(expected as unknown as CborValue),
      canonicalCbor(resultSnapshot as unknown as CborValue),
    )
  ) {
    throw new Error('V5 authorization result root mismatch.');
  }
}

function authorizeHit(hit: KnowledgeQueryHitV1, policy: KnowledgePolicyV1, principal: string, action: KnowledgePolicyActionV1): boolean {
  const rules = Array.isArray(policy.rules) ? policy.rules : [];
  const matches = rules.filter((rule) => rule.action === action && (rule.principal === undefined || rule.principal === principal) && (rule.kind === undefined || rule.kind.toLowerCase() === hit.kind));
  if (matches.some((rule) => rule.effect === 'deny')) return false;
  if (matches.some((rule) => rule.effect === 'allow')) return true;
  return policy.default === 'allow';
}

function isKnowledgeImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): input is KnowledgeImageV5 {
  return isPlainRecord(input) && hasOwn(input, 'stateRoot') && hasOwn(input, 'objects');
}
