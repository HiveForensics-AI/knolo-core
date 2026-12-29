import { withPolicyReason } from './policy_problem.js';
import {
  canonicalCbor,
  digestDomain,
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
  type KnowledgePolicyRuleV1,
  type KnowledgePolicyV1,
} from './knowledge_image_v5.js';
import {
  evaluateKnowledgeQueryPolicyV5,
  type KnowledgeAuthorizationResultV1,
  type KnowledgePolicyActionV1,
} from './knowledge_policy_v5.js';
import {
  queryKnowledgeImageV5,
  type KnowledgeQueryPlanV1,
  type KnowledgeQueryResultV1,
} from './knowledge_query_v5.js';
import {
  authorityProblem,
  SIGNATURE_PROBLEM,
} from './utils/authority_problem.js';
import {
  verifyKnowledgeAuthorityEnvelopeWithEd25519,
  type Ed25519AuthorityKeyringV1,
} from './knowledge_crypto_v5.js';
import type {
  KnowledgeAuthorityEnvelopeV1,
  KnowledgeAuthorityVerificationV1,
  KnowledgeDelegationV1,
} from './knowledge_authority_v5.js';

export type KnowledgeAuthorityKeyringProviderV1 = (root: Digest | undefined) => Ed25519AuthorityKeyringV1 | undefined | Promise<Ed25519AuthorityKeyringV1 | undefined>;

export type KnowledgeAuthoritySessionInputV1 = {
  image: KnowledgeImageV5 | ArrayBufferLike | Uint8Array;
  expression: string | KnowledgeQueryPlanV1;
  policy: KnowledgePolicyV1;
  action?: KnowledgePolicyActionV1;
  envelope: KnowledgeAuthorityEnvelopeV1;
  now: number;
};

export type KnowledgeAuthoritySessionV1 = {
  version: 1;
  stateRoot: Digest;
  keyringRoot?: Digest;
  query: KnowledgeQueryResultV1;
  authorization: KnowledgeAuthorizationResultV1;
  authority: KnowledgeAuthorityVerificationV1;
  sessionRoot: Digest;
};

const STRICT_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag,
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer',
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset',
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength',
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength',
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached',
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const REGEXP_SOURCE_GETTER = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = typeof BigInt !== 'undefined' ? BigInt.prototype.valueOf : undefined;
const OBJECT_TO_STRING = Object.prototype.toString;
const NATIVE_IS_ERROR = (Error as { isError?: (value: unknown) => boolean }).isError;

function hasInternalSlot(probe: () => unknown): boolean {
  try {
    probe();
    return true;
  } catch {
    return false;
  }
}

function isErrorLike(value: object): boolean {
  if (typeof NATIVE_IS_ERROR === 'function' && NATIVE_IS_ERROR(value)) {
    return true;
  }
  // On runtimes without Error.isError, Object.prototype.toString is the only
  // brand probe left, and an Error whose prototype was stripped can spoof it
  // with an own Symbol.toStringTag of 'Object'. Treat any own or inherited
  // toStringTag as error-like so such a value is never accepted as a plain
  // record.
  if (hasOwn(value, Symbol.toStringTag)) {
    return true;
  }
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== null && proto !== Object.prototype && Symbol.toStringTag in value) {
      return true;
    }
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function isExoticObject(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    isArrayBufferLike(value) ||
    isSharedArrayBufferLike(value) ||
    isErrorLike(value) ||
    hasInternalSlot(() => DATE_GET_TIME.call(value)) ||
    (REGEXP_SOURCE_GETTER !== undefined && hasInternalSlot(() => REGEXP_SOURCE_GETTER.call(value))) ||
    hasInternalSlot(() => MAP_HAS.call(value, undefined)) ||
    hasInternalSlot(() => SET_HAS.call(value, undefined)) ||
    hasInternalSlot(() => WEAK_MAP_HAS.call(value, value)) ||
    hasInternalSlot(() => WEAK_SET_HAS.call(value, value)) ||
    hasInternalSlot(() => BOOLEAN_VALUE_OF.call(value)) ||
    hasInternalSlot(() => NUMBER_VALUE_OF.call(value)) ||
    hasInternalSlot(() => STRING_VALUE_OF.call(value)) ||
    hasInternalSlot(() => SYMBOL_VALUE_OF.call(value)) ||
    (BIGINT_VALUE_OF !== undefined && hasInternalSlot(() => BIGINT_VALUE_OF.call(value)))
  );
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return !isExoticObject(value);
}

type OwnReadResult =
  | { present: false; value: undefined }
  | { present: true; value: unknown };

function readOwnProp(record: object, key: string, errorMessage: string): OwnReadResult {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    throw new Error(errorMessage);
  }
  if (!desc) return { present: false, value: undefined };
  if (hasOwn(desc, 'value')) {
    return { present: true, value: desc.value };
  }
  if (typeof desc.get === 'function') {
    try {
      return { present: true, value: desc.get.call(record) };
    } catch {
      throw new Error(errorMessage);
    }
  }
  return { present: true, value: undefined };
}

function ownProp(record: Record<string, unknown>, key: string, errorMessage: string): unknown {
  return readOwnProp(record, key, errorMessage).value;
}

function readOwnOrRejectInherited(record: object, key: string, errorMessage: string): unknown {
  const read = readOwnProp(record, key, errorMessage);
  if (read.present) {
    return read.value;
  }
  let hasInherited = false;
  let inheritedValue: unknown;
  try {
    hasInherited = key in record;
    if (hasInherited) {
      inheritedValue = (record as Record<string, unknown>)[key];
    }
  } catch {
    throw new Error(errorMessage);
  }
  if (hasInherited && inheritedValue !== undefined) {
    throw new Error(errorMessage);
  }
  return undefined;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}

function assertStrictDigest(value: unknown, label: string): Digest {
  if (typeof value !== 'string' || !STRICT_DIGEST_RE.test(value)) {
    throw new Error(`Malformed V5 authority session ${label}.`);
  }
  return value;
}

function isDetachedArrayBuffer(buffer: unknown): boolean {
  if (!buffer || typeof buffer !== 'object') return false;
  if (ARRAY_BUFFER_DETACHED_GETTER) {
    try {
      return ARRAY_BUFFER_DETACHED_GETTER.call(buffer) === true;
    } catch {
      return false;
    }
  }
  try {
    new DataView(buffer as ArrayBufferLike);
    return false;
  } catch {
    return true;
  }
}

function isUint8ArrayLike(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value) || !TYPED_ARRAY_TAG_GETTER) {
    return false;
  }
  try {
    return TYPED_ARRAY_TAG_GETTER.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isArrayBufferLike(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !ARRAY_BUFFER_BYTE_LENGTH_GETTER) return false;
  try {
    ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function isSharedArrayBufferLike(value: unknown): value is SharedArrayBuffer {
  if (!value || typeof value !== 'object' || !SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER) return false;
  try {
    SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function snapshotUint8Array(value: unknown, errorMessage: string): Uint8Array {
  if (
    !isUint8ArrayLike(value) ||
    !TYPED_ARRAY_BUFFER_GETTER ||
    !TYPED_ARRAY_BYTE_OFFSET_GETTER ||
    !TYPED_ARRAY_BYTE_LENGTH_GETTER
  ) {
    throw new Error(errorMessage);
  }
  try {
    const backing = TYPED_ARRAY_BUFFER_GETTER.call(value);
    if (isArrayBufferLike(backing)) {
      if (isDetachedArrayBuffer(backing)) throw new Error(errorMessage);
    } else if (!isSharedArrayBufferLike(backing)) {
      throw new Error(errorMessage);
    }
    const byteOffset = Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(value));
    const byteLength = Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(value));
    if (byteLength === 0) throw new Error(errorMessage);
    const view = new Uint8Array(backing as ArrayBufferLike, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    throw new Error(errorMessage);
  }
}

function resolveVerifiedSessionImage(raw: unknown): KnowledgeImageV5 {
  if (isUint8ArrayLike(raw)) {
    const copy = snapshotUint8Array(raw, 'Malformed V5 authority session image.');
    return mountKnowledgeImageV5(copy);
  }
  if (isArrayBufferLike(raw)) {
    if (isDetachedArrayBuffer(raw)) throw new Error('Malformed V5 authority session image.');
    const byteLength = Number(ARRAY_BUFFER_BYTE_LENGTH_GETTER!.call(raw));
    if (byteLength === 0) throw new Error('Malformed V5 authority session image.');
    const view = new Uint8Array(raw, 0, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return mountKnowledgeImageV5(copy);
  }
  if (isSharedArrayBufferLike(raw)) {
    const byteLength = Number(SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER!.call(raw));
    if (byteLength === 0) throw new Error('Malformed V5 authority session image.');
    const view = new Uint8Array(raw, 0, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return mountKnowledgeImageV5(copy);
  }
  if (!isPlainRecord(raw)) {
    throw new Error('Malformed V5 authority session image.');
  }
  const rawBytes = ownProp(raw, 'bytes', 'Malformed V5 authority session image.');
  const stateRoot = ownProp(raw, 'stateRoot', 'Malformed V5 authority session image.');
  const objects = ownProp(raw, 'objects', 'Malformed V5 authority session image.');
  const commitRead = readOwnProp(raw, 'commit', 'Malformed V5 authority session image.');
  const commit = commitRead.value;
  if (objects === undefined || !isUint8ArrayLike(rawBytes)) {
    throw new Error('Malformed V5 authority session image.');
  }
  const bytesCopy = snapshotUint8Array(rawBytes, 'Malformed V5 authority session image.');
  const mounted = mountKnowledgeImageV5(bytesCopy);
  if (stateRoot !== mounted.stateRoot) {
    throw new Error('V5 authority session image state root mismatch.');
  }
  if (commitRead.present && commit !== undefined) {
    if (!isPlainRecord(commit)) {
      throw new Error('V5 authority session image policy root mismatch.');
    }
    const policyRootRead = readOwnProp(
      commit,
      'policyRoot',
      'V5 authority session image policy root mismatch.',
    );
    if (!policyRootRead.present || policyRootRead.value !== mounted.commit.policyRoot) {
      throw new Error('V5 authority session image policy root mismatch.');
    }
  }
  return mounted;
}

function snapshotSessionPolicy(raw: unknown): KnowledgePolicyV1 {
  if (!isPlainRecord(raw)) {
    throw new Error('Malformed V5 authority session policy.');
  }
  const version = ownProp(raw, 'version', 'Malformed V5 authority session policy.');
  const defaultEffect = ownProp(raw, 'default', 'Malformed V5 authority session policy.');
  if (version !== 1 || (defaultEffect !== 'allow' && defaultEffect !== 'deny')) {
    throw new Error('Malformed V5 authority session policy.');
  }
  const rawRules = ownProp(raw, 'rules', 'Malformed V5 authority session policy.');
  if (rawRules === undefined) {
    return { version: 1, default: defaultEffect };
  }
  if (!Array.isArray(rawRules)) {
    throw new Error('Malformed V5 authority session policy.');
  }
  const rules: KnowledgePolicyRuleV1[] = [];
  const length = rawRules.length;
  for (let i = 0; i < length; i += 1) {
    if (!hasOwn(rawRules, i)) {
      throw new Error('Malformed V5 authority session policy.');
    }
    const rawRule = rawRules[i];
    if (rawRules.length !== length) {
      throw new Error('Malformed V5 authority session policy.');
    }
    if (!isPlainRecord(rawRule)) {
      throw new Error('Malformed V5 authority session policy.');
    }
    const effect = ownProp(rawRule, 'effect', 'Malformed V5 authority session policy.');
    const action = ownProp(rawRule, 'action', 'Malformed V5 authority session policy.');
    const principal = ownProp(rawRule, 'principal', 'Malformed V5 authority session policy.');
    const kind = ownProp(rawRule, 'kind', 'Malformed V5 authority session policy.');
    if (
      (effect !== 'allow' && effect !== 'deny') ||
      (action !== 'query' && action !== 'read') ||
      (principal !== undefined && (typeof principal !== 'string' || principal.length === 0)) ||
      (kind !== undefined && (typeof kind !== 'string' || kind.length === 0))
    ) {
      throw new Error('Malformed V5 authority session policy.');
    }
    rules.push({
      effect,
      action,
      ...(principal === undefined ? {} : { principal }),
      ...(kind === undefined ? {} : { kind }),
    });
  }
  return { version: 1, default: defaultEffect, rules };
}

function snapshotSessionEnvelope(raw: unknown): {
  envelope: KnowledgeAuthorityEnvelopeV1;
  subject: string;
  requestedKeyringRoot: Digest | undefined;
} {
  if (!isPlainRecord(raw)) throw new Error('Malformed V5 authority session envelope.');
  const rawKeyringRoot = readOwnOrRejectInherited(
    raw,
    'keyringRoot',
    'Malformed V5 authority session keyringRoot.',
  );
  const requestedKeyringRoot =
    rawKeyringRoot === undefined ? undefined : assertStrictDigest(rawKeyringRoot, 'keyringRoot');

  const version = ownProp(raw, 'version', 'Malformed V5 authority session envelope.');
  const issuer = ownProp(raw, 'issuer', 'Malformed V5 authority session envelope.');
  const subject = ownProp(raw, 'subject', 'Malformed V5 authority session envelope.');
  const authorizationRoot = ownProp(raw, 'authorizationRoot', 'Malformed V5 authority session envelope.');
  const issuedAt = ownProp(raw, 'issuedAt', 'Malformed V5 authority session envelope.');
  const expiresAt = ownProp(raw, 'expiresAt', 'Malformed V5 authority session envelope.');
  const algorithm = ownProp(raw, 'algorithm', 'Malformed V5 authority session envelope.');
  const keyId = ownProp(raw, 'keyId', 'Malformed V5 authority session envelope.');
  const rawDelegations = ownProp(raw, 'delegations', 'Malformed V5 authority session envelope.');
  const rawSignature = ownProp(raw, 'signature', 'Malformed V5 authority session envelope.');

  if (
    version !== 1 ||
    typeof issuer !== 'string' ||
    issuer.trim().length === 0 ||
    typeof subject !== 'string' ||
    subject.trim().length === 0 ||
    typeof authorizationRoot !== 'string' ||
    authorizationRoot.trim().length === 0 ||
    !isNonNegativeSafeInteger(issuedAt) ||
    !isNonNegativeSafeInteger(expiresAt) ||
    typeof algorithm !== 'string' ||
    algorithm.trim().length === 0 ||
    (keyId !== undefined && (typeof keyId !== 'string' || keyId.trim().length === 0)) ||
    !Array.isArray(rawDelegations)
  ) {
    throw new Error(
      'Malformed V5 authority session envelope.' +
        authorityProblem({
          version, issuer, subject, authorizationRoot, issuedAt, expiresAt, algorithm, keyId, delegations: rawDelegations,
        }),
    );
  }
  const signature = snapshotUint8Array(
    rawSignature,
    `Malformed V5 authority session envelope. ${SIGNATURE_PROBLEM}`,
  );

  const delegations: KnowledgeDelegationV1[] = [];
  const delLength = rawDelegations.length;
  for (let i = 0; i < delLength; i += 1) {
    if (!hasOwn(rawDelegations, i)) {
      throw new Error('Malformed V5 authority session envelope.');
    }
    const rawDel = rawDelegations[i];
    if (rawDelegations.length !== delLength) {
      throw new Error('Malformed V5 authority session envelope.');
    }
    if (!isPlainRecord(rawDel)) {
      throw new Error('Malformed V5 authority session envelope.');
    }
    const at = `delegations[${i}].`;
    const delVersion = ownProp(rawDel, 'version', 'Malformed V5 authority session envelope.');
    const delegator = ownProp(rawDel, 'delegator', 'Malformed V5 authority session envelope.');
    const delegatee = ownProp(rawDel, 'delegatee', 'Malformed V5 authority session envelope.');
    const delAction = ownProp(rawDel, 'action', 'Malformed V5 authority session envelope.');
    const delIssuedAt = ownProp(rawDel, 'issuedAt', 'Malformed V5 authority session envelope.');
    const delExpiresAt = ownProp(rawDel, 'expiresAt', 'Malformed V5 authority session envelope.');
    const delAlgorithm = ownProp(rawDel, 'algorithm', 'Malformed V5 authority session envelope.');
    const delKeyId = ownProp(rawDel, 'keyId', 'Malformed V5 authority session envelope.');
    const delRawSig = ownProp(rawDel, 'signature', 'Malformed V5 authority session envelope.');
    if (
      delVersion !== 1 ||
      typeof delegator !== 'string' ||
      delegator.trim().length === 0 ||
      typeof delegatee !== 'string' ||
      delegatee.trim().length === 0 ||
      (delAction !== 'query' && delAction !== 'read') ||
      !isNonNegativeSafeInteger(delIssuedAt) ||
      !isNonNegativeSafeInteger(delExpiresAt) ||
      typeof delAlgorithm !== 'string' ||
      delAlgorithm.trim().length === 0 ||
      (delKeyId !== undefined && (typeof delKeyId !== 'string' || delKeyId.trim().length === 0))
    ) {
      throw new Error(
        'Malformed V5 authority session envelope.' +
          authorityProblem(
            {
              version: delVersion, delegator, delegatee, action: delAction, issuedAt: delIssuedAt, expiresAt: delExpiresAt,
              algorithm: delAlgorithm, keyId: delKeyId,
            },
            at,
          ),
      );
    }
    const delSignature = snapshotUint8Array(
      delRawSig,
      `Malformed V5 authority session envelope. ${at}${SIGNATURE_PROBLEM}`,
    );
    delegations.push({
      version: 1,
      delegator,
      delegatee,
      action: delAction,
      issuedAt: delIssuedAt,
      expiresAt: delExpiresAt,
      algorithm: delAlgorithm,
      ...(delKeyId === undefined ? {} : { keyId: delKeyId }),
      signature: delSignature,
    });
  }

  const envelope: KnowledgeAuthorityEnvelopeV1 = {
    version: 1,
    issuer,
    subject,
    authorizationRoot: authorizationRoot as Digest,
    ...(requestedKeyringRoot === undefined ? {} : { keyringRoot: requestedKeyringRoot }),
    issuedAt,
    expiresAt,
    algorithm,
    ...(keyId === undefined ? {} : { keyId }),
    delegations,
    signature,
  };
  return { envelope, subject, requestedKeyringRoot };
}

function snapshotExpression(raw: unknown): string | KnowledgeQueryPlanV1 {
  if (typeof raw === 'string') {
    if (raw.trim().length === 0) {
      throw new Error('Malformed V5 authority session expression.');
    }
    return raw;
  }
  if (!isPlainRecord(raw)) {
    throw new Error('Malformed V5 authority session expression.');
  }
  return clonePlainRecord(raw, new Set()) as unknown as KnowledgeQueryPlanV1;
}

function clonePlainRecord(value: unknown, seen: Set<object>): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') {
    return value;
  }
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || seen.has(value)) {
    throw new Error('Malformed V5 authority session expression.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const length = value.length;
      const out = new Array<unknown>(length);
      for (let i = 0; i < length; i += 1) {
        if (!hasOwn(value, i)) {
          throw new Error('Malformed V5 authority session expression.');
        }
        const item = clonePlainRecord(value[i], seen);
        if (value.length !== length) {
          throw new Error('Malformed V5 authority session expression.');
        }
        out[i] = item;
      }
      if (value.length !== length) {
        throw new Error('Malformed V5 authority session expression.');
      }
      return out;
    }
    if (!isPlainRecord(value)) {
      throw new Error('Malformed V5 authority session expression.');
    }
    let out: Record<string, unknown>;
    let keys: Array<string | symbol>;
    try {
      out = Object.getPrototypeOf(value) === null ? Object.create(null) : {};
      keys = Reflect.ownKeys(value);
    } catch {
      throw new Error('Malformed V5 authority session expression.');
    }
    const descriptors: Array<[string, PropertyDescriptor]> = [];
    for (const key of keys) {
      if (typeof key !== 'string') continue;
      let desc: PropertyDescriptor | undefined;
      try {
        desc = Object.getOwnPropertyDescriptor(value, key);
      } catch {
        throw new Error('Malformed V5 authority session expression.');
      }
      if (!desc || !desc.enumerable) continue;
      descriptors.push([key, desc]);
    }
    for (const [key, desc] of descriptors) {
      let propValue: unknown;
      if (hasOwn(desc, 'value')) {
        propValue = desc.value;
      } else if (typeof desc.get === 'function') {
        try {
          propValue = desc.get.call(value);
        } catch {
          throw new Error('Malformed V5 authority session expression.');
        }
      } else {
        propValue = undefined;
      }
      Object.defineProperty(out, key, {
        value: clonePlainRecord(propValue, seen),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

export function authoritySessionRootV1(input: {
  stateRoot: Digest;
  planRoot: Digest;
  resultRoot: Digest;
  authorizationRoot: Digest;
  envelopeRoot: Digest;
  keyringRoot?: Digest;
}): Digest {
  if (!isPlainRecord(input)) {
    throw new Error('Malformed V5 authority session root input.');
  }
  const authorizationRoot = assertStrictDigest(
    ownProp(input, 'authorizationRoot', 'Malformed V5 authority session root input.'),
    'authorizationRoot',
  );
  const envelopeRoot = assertStrictDigest(
    ownProp(input, 'envelopeRoot', 'Malformed V5 authority session root input.'),
    'envelopeRoot',
  );
  const planRoot = assertStrictDigest(
    ownProp(input, 'planRoot', 'Malformed V5 authority session root input.'),
    'planRoot',
  );
  const resultRoot = assertStrictDigest(
    ownProp(input, 'resultRoot', 'Malformed V5 authority session root input.'),
    'resultRoot',
  );
  const stateRoot = assertStrictDigest(
    ownProp(input, 'stateRoot', 'Malformed V5 authority session root input.'),
    'stateRoot',
  );
  const rawKeyringRoot = readOwnOrRejectInherited(
    input,
    'keyringRoot',
    'Malformed V5 authority session keyringRoot.',
  );
  const keyringRoot = rawKeyringRoot === undefined ? null : assertStrictDigest(rawKeyringRoot, 'keyringRoot');
  return digestDomain('authority-session', canonicalCbor({
    authorizationRoot,
    envelopeRoot,
    keyringRoot,
    planRoot,
    resultRoot,
    stateRoot,
    version: 1,
  } as unknown as CborValue));
}

export async function verifyKnowledgeAuthoritySessionWithEd25519(
  input: KnowledgeAuthoritySessionInputV1,
  resolveKeyring: KnowledgeAuthorityKeyringProviderV1,
  cryptoLike?: { subtle: SubtleCrypto },
): Promise<KnowledgeAuthoritySessionV1> {
  if (typeof resolveKeyring !== 'function') throw new Error('V5 authority keyring provider is required.');
  if (!isPlainRecord(input)) throw new Error('Malformed V5 authority session input.');
  const rawAction = readOwnOrRejectInherited(
    input,
    'action',
    'Malformed V5 authority session action.',
  );
  if (rawAction !== undefined && rawAction !== 'query' && rawAction !== 'read') {
    throw new Error('Malformed V5 authority session action.');
  }
  const action: KnowledgePolicyActionV1 = rawAction ?? 'query';

  const rawNow = ownProp(input, 'now', 'Malformed V5 authority session now.');
  if (!isNonNegativeSafeInteger(rawNow)) {
    throw new Error('Malformed V5 authority session now.' + authorityProblem({ now: rawNow }));
  }
  const now = rawNow;

  const { envelope, subject, requestedKeyringRoot } = snapshotSessionEnvelope(
    ownProp(input, 'envelope', 'Malformed V5 authority session envelope.'),
  );
  const expression = snapshotExpression(
    ownProp(input, 'expression', 'Malformed V5 authority session expression.'),
  );
  const rawPolicy = ownProp(input, 'policy', 'Malformed V5 authority session policy.');
  const policy = withPolicyReason(rawPolicy, () => snapshotSessionPolicy(rawPolicy));
  const rawImage = ownProp(input, 'image', 'Malformed V5 authority session image.');
  if (rawImage === undefined) throw new Error('Malformed V5 authority session image.');
  const image = resolveVerifiedSessionImage(rawImage);

  const query = queryKnowledgeImageV5(image, expression);
  const authorization = evaluateKnowledgeQueryPolicyV5(image, query, policy, subject, action);
  const keyring = await resolveKeyring(requestedKeyringRoot);
  if (!keyring) throw new Error('V5 authority keyring root is unavailable.');
  const authority = await verifyKnowledgeAuthorityEnvelopeWithEd25519(image, query, policy, authorization, envelope, keyring, now, cryptoLike);
  if (authority.keyringRoot !== requestedKeyringRoot) {
    throw new Error('V5 authority session keyring root mismatch.');
  }
  const sessionRoot = authoritySessionRootV1({ stateRoot: query.stateRoot, planRoot: query.planRoot, resultRoot: query.resultRoot, authorizationRoot: authorization.authorizationRoot, envelopeRoot: authority.envelopeRoot, keyringRoot: authority.keyringRoot });
  return { version: 1, stateRoot: query.stateRoot, ...(authority.keyringRoot === undefined ? {} : { keyringRoot: authority.keyringRoot }), query, authorization, authority, sessionRoot };
}
