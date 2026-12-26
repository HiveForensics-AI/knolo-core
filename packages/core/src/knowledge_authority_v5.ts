import {
  canonicalCbor,
  digestBytes,
  digestDomain,
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
} from './knowledge_image_v5.js';
import { withPolicyReason } from './policy_problem.js';
import { verifyKnowledgeAuthorizationResultV5, type KnowledgeAuthorizationResultV1, type KnowledgePolicyActionV1 } from './knowledge_policy_v5.js';
import {
  authorityProblem,
  authorityWindowProblem,
  SIGNATURE_PROBLEM,
} from './utils/authority_problem.js';
import type { KnowledgePolicyRuleV1, KnowledgePolicyV1 } from './knowledge_image_v5.js';
import type { KnowledgeQueryResultV1 } from './knowledge_query_v5.js';

const MAX_DELEGATION_DEPTH = 8;
const SHA256_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;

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

export type KnowledgeDelegationV1 = {
  version: 1;
  delegator: string;
  delegatee: string;
  action: KnowledgePolicyActionV1;
  issuedAt: number;
  expiresAt: number;
  algorithm: string;
  keyId?: string;
  signature: Uint8Array;
};

export type KnowledgeAuthorityEnvelopeV1 = {
  version: 1;
  issuer: string;
  subject: string;
  authorizationRoot: Digest;
  keyringRoot?: Digest;
  issuedAt: number;
  expiresAt: number;
  algorithm: string;
  keyId?: string;
  delegations: KnowledgeDelegationV1[];
  signature: Uint8Array;
};

export type KnowledgeAuthorityVerificationV1 = {
  valid: true;
  envelopeRoot: Digest;
  issuer: string;
  subject: string;
  authorizationRoot: Digest;
  keyringRoot?: Digest;
  delegationDepth: number;
};

export type KnowledgeAuthorityVerificationOptionsV1 = {
  now: number;
  resolveKey: (principal: string, algorithm: string, keyId?: string) => Uint8Array | undefined;
  verifySignature: (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean;
  maxDelegationDepth?: number;
  expectedKeyringRoot?: Digest;
};

export type KnowledgeAuthorityAsyncVerificationOptionsV1 = Omit<KnowledgeAuthorityVerificationOptionsV1, 'verifySignature'> & {
  verifySignature: (algorithm: string, key: Uint8Array, message: Uint8Array, signature: Uint8Array) => boolean | Promise<boolean>;
};

type SnapshotOptionsBase = {
  now: number;
  expectedKeyringRoot?: Digest;
  maxDepth: number;
  resolveKey: KnowledgeAuthorityVerificationOptionsV1['resolveKey'];
};

type SnapshotSyncOptions = SnapshotOptionsBase & {
  verifySignature: KnowledgeAuthorityVerificationOptionsV1['verifySignature'];
};

type SnapshotAsyncOptions = SnapshotOptionsBase & {
  verifySignature: KnowledgeAuthorityAsyncVerificationOptionsV1['verifySignature'];
};

export function authorityEnvelopePayloadV1(envelope: KnowledgeAuthorityEnvelopeV1): Uint8Array {
  const snapshot = snapshotEnvelopeForPayload(envelope, false);
  return encodeAuthorityEnvelopePayload(snapshot);
}

export function delegationPayloadV1(delegation: KnowledgeDelegationV1): Uint8Array {
  const snapshot = snapshotDelegationForPayload(delegation, false);
  return encodeDelegationPayload(snapshot);
}

export function authorityEnvelopeRootV1(envelope: KnowledgeAuthorityEnvelopeV1): Digest {
  const snapshot = snapshotEnvelopeForPayload(envelope, true);
  return digestDomain('authority-envelope', canonicalCbor({
    payload: encodeAuthorityEnvelopePayload(snapshot),
    signature: snapshot.signature,
  } as unknown as CborValue));
}

export function delegationRootV1(delegation: KnowledgeDelegationV1): Digest {
  const snapshot = snapshotDelegationForPayload(delegation, true);
  return digestDomain('delegation', canonicalCbor({
    payload: encodeDelegationPayload(snapshot),
    signature: snapshot.signature,
  } as unknown as CborValue));
}

export function verifyKnowledgeAuthorityEnvelopeV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV1,
  policy: KnowledgePolicyV1,
  authorization: KnowledgeAuthorizationResultV1,
  envelope: KnowledgeAuthorityEnvelopeV1,
  options: KnowledgeAuthorityVerificationOptionsV1,
): KnowledgeAuthorityVerificationV1 {
  const opts = validateVerificationOptions(options) as SnapshotSyncOptions;
  const image = resolveVerifiedImage(input);
  const snapshot = snapshotAuthorityEnvelope(envelope, opts.now, opts.maxDepth);
  const querySnapshot = snapshotQueryResult(queryResult);
  const policySnapshot = withPolicyReason(policy, () => snapshotPolicy(policy));
  const authSnapshot = snapshotAuthorizationResult(authorization);
  verifyKnowledgeAuthorizationResultV5(image, querySnapshot, policySnapshot, authSnapshot);
  if (authSnapshot.stateRoot !== image.stateRoot || snapshot.envelope.authorizationRoot !== authSnapshot.authorizationRoot) throw new Error('V5 authority authorization root mismatch.');
  if (snapshot.envelope.keyringRoot !== opts.expectedKeyringRoot) throw new Error('V5 authority keyring root mismatch.');
  if (snapshot.envelope.subject !== authSnapshot.principal) throw new Error('V5 authority subject does not match the authorization principal.');

  for (let index = 0; index < snapshot.delegations.length; index += 1) {
    if (snapshot.delegations[index].delegation.action !== authSnapshot.action) throw new Error(`V5 delegation is invalid for this action or time. delegations[${index}].action must be "${authSnapshot.action}", as in the authorization.`);
  }
  verifyPrincipalSignature(snapshot.envelope.issuer, snapshot.envelope.algorithm, snapshot.envelope.keyId, snapshot.envelopePayload, snapshot.envelope.signature, opts);
  let previous = snapshot.envelope.issuer;
  for (let index = 0; index < snapshot.delegations.length; index += 1) {
    const { delegation, payload } = snapshot.delegations[index];
    if (delegation.delegator !== previous) throw new Error('V5 delegation chain is discontinuous.');
    verifyPrincipalSignature(delegation.delegator, delegation.algorithm, delegation.keyId, payload, delegation.signature, opts);
    previous = delegation.delegatee;
  }
  if (snapshot.delegations.length > 0 && previous !== snapshot.envelope.subject) throw new Error('V5 delegation chain does not reach the authority subject.');
  return { valid: true, envelopeRoot: snapshot.envelopeRoot, issuer: snapshot.envelope.issuer, subject: snapshot.envelope.subject, authorizationRoot: snapshot.envelope.authorizationRoot, ...(snapshot.envelope.keyringRoot === undefined ? {} : { keyringRoot: snapshot.envelope.keyringRoot }), delegationDepth: snapshot.delegations.length };
}

export async function verifyKnowledgeAuthorityEnvelopeV5Async(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV1,
  policy: KnowledgePolicyV1,
  authorization: KnowledgeAuthorizationResultV1,
  envelope: KnowledgeAuthorityEnvelopeV1,
  options: KnowledgeAuthorityAsyncVerificationOptionsV1,
): Promise<KnowledgeAuthorityVerificationV1> {
  const opts = validateVerificationOptions(options) as SnapshotAsyncOptions;
  const image = resolveVerifiedImage(input);
  const snapshot = snapshotAuthorityEnvelope(envelope, opts.now, opts.maxDepth);
  const querySnapshot = snapshotQueryResult(queryResult);
  const policySnapshot = withPolicyReason(policy, () => snapshotPolicy(policy));
  const authSnapshot = snapshotAuthorizationResult(authorization);
  verifyKnowledgeAuthorizationResultV5(image, querySnapshot, policySnapshot, authSnapshot);
  if (authSnapshot.stateRoot !== image.stateRoot || snapshot.envelope.authorizationRoot !== authSnapshot.authorizationRoot) throw new Error('V5 authority authorization root mismatch.');
  if (snapshot.envelope.keyringRoot !== opts.expectedKeyringRoot) throw new Error('V5 authority keyring root mismatch.');
  if (snapshot.envelope.subject !== authSnapshot.principal) throw new Error('V5 authority subject does not match the authorization principal.');

  for (let index = 0; index < snapshot.delegations.length; index += 1) {
    if (snapshot.delegations[index].delegation.action !== authSnapshot.action) throw new Error(`V5 delegation is invalid for this action or time. delegations[${index}].action must be "${authSnapshot.action}", as in the authorization.`);
  }
  await verifyPrincipalSignatureAsync(snapshot.envelope.issuer, snapshot.envelope.algorithm, snapshot.envelope.keyId, snapshot.envelopePayload, snapshot.envelope.signature, opts);
  let previous = snapshot.envelope.issuer;
  for (let index = 0; index < snapshot.delegations.length; index += 1) {
    const { delegation, payload } = snapshot.delegations[index];
    if (delegation.delegator !== previous) throw new Error('V5 delegation chain is discontinuous.');
    await verifyPrincipalSignatureAsync(delegation.delegator, delegation.algorithm, delegation.keyId, payload, delegation.signature, opts);
    previous = delegation.delegatee;
  }
  if (snapshot.delegations.length > 0 && previous !== snapshot.envelope.subject) throw new Error('V5 delegation chain does not reach the authority subject.');
  return { valid: true, envelopeRoot: snapshot.envelopeRoot, issuer: snapshot.envelope.issuer, subject: snapshot.envelope.subject, authorizationRoot: snapshot.envelope.authorizationRoot, ...(snapshot.envelope.keyringRoot === undefined ? {} : { keyringRoot: snapshot.envelope.keyringRoot }), delegationDepth: snapshot.delegations.length };
}

function encodeAuthorityEnvelopePayload(envelope: KnowledgeAuthorityEnvelopeV1): Uint8Array {
  return canonicalCbor({
    algorithm: envelope.algorithm,
    authorizationRoot: envelope.authorizationRoot,
    delegations: envelope.delegations.map((delegation) => delegationRootPayload(delegation)),
    expiresAt: envelope.expiresAt,
    issuedAt: envelope.issuedAt,
    issuer: envelope.issuer,
    subject: envelope.subject,
    version: envelope.version,
    ...(envelope.keyringRoot === undefined ? {} : { keyringRoot: envelope.keyringRoot }),
    ...(envelope.keyId === undefined ? {} : { keyId: envelope.keyId }),
  } as unknown as CborValue);
}

function encodeDelegationPayload(delegation: KnowledgeDelegationV1): Uint8Array {
  return canonicalCbor({
    action: delegation.action,
    algorithm: delegation.algorithm,
    delegatee: delegation.delegatee,
    delegator: delegation.delegator,
    expiresAt: delegation.expiresAt,
    issuedAt: delegation.issuedAt,
    version: delegation.version,
    ...(delegation.keyId === undefined ? {} : { keyId: delegation.keyId }),
  } as unknown as CborValue);
}

function snapshotDelegationForPayload(
  raw: unknown,
  requireSignature: boolean,
  at = '',
): KnowledgeDelegationV1 {
  if (!isPlainRecord(raw)) throw new Error('Malformed V5 delegation.');
  const version = ownValue(raw, 'version');
  const delegator = ownValue(raw, 'delegator');
  const delegatee = ownValue(raw, 'delegatee');
  const action = ownValue(raw, 'action');
  const issuedAt = ownValue(raw, 'issuedAt');
  const expiresAt = ownValue(raw, 'expiresAt');
  const algorithm = ownValue(raw, 'algorithm');
  const keyId = ownValue(raw, 'keyId');
  const rawSig = ownValue(raw, 'signature');
  if (
    !requireSignature &&
    (version === undefined ||
      delegator === undefined ||
      delegatee === undefined ||
      action === undefined ||
      issuedAt === undefined ||
      expiresAt === undefined ||
      algorithm === undefined)
  ) {
    throw new Error('Unsupported V5 CBOR value.');
  }
  if (
    version !== 1 ||
    typeof delegator !== 'string' ||
    typeof delegatee !== 'string' ||
    (action !== 'query' && action !== 'read') ||
    typeof issuedAt !== 'number' ||
    !Number.isSafeInteger(issuedAt) ||
    Object.is(issuedAt, -0) ||
    typeof expiresAt !== 'number' ||
    !Number.isSafeInteger(expiresAt) ||
    Object.is(expiresAt, -0) ||
    typeof algorithm !== 'string' ||
    (keyId !== undefined && typeof keyId !== 'string')
  ) {
    throw new Error(
      'Malformed V5 delegation.' +
        authorityProblem({ version, delegator, delegatee, action, issuedAt, expiresAt, algorithm, keyId }, at),
    );
  }
  const signature = requireSignature
    ? snapshotUint8Array(rawSig, `Malformed V5 delegation. ${at}signature must be a Uint8Array.`, true)
    : rawSig === undefined
      ? new Uint8Array(0)
      : snapshotUint8Array(rawSig, `Malformed V5 delegation. ${at}signature must be a Uint8Array.`, true);
  return {
    version: 1,
    delegator,
    delegatee,
    action,
    issuedAt,
    expiresAt,
    algorithm,
    ...(keyId === undefined ? {} : { keyId }),
    signature,
  };
}

function snapshotEnvelopeForPayload(
  raw: unknown,
  requireSignature: boolean,
): KnowledgeAuthorityEnvelopeV1 {
  if (!isPlainRecord(raw)) throw new Error('Malformed V5 authority envelope.');
  const version = ownValue(raw, 'version');
  const issuer = ownValue(raw, 'issuer');
  const subject = ownValue(raw, 'subject');
  const authorizationRoot = ownValue(raw, 'authorizationRoot');
  const keyringRoot = ownValue(raw, 'keyringRoot');
  const issuedAt = ownValue(raw, 'issuedAt');
  const expiresAt = ownValue(raw, 'expiresAt');
  const algorithm = ownValue(raw, 'algorithm');
  const keyId = ownValue(raw, 'keyId');
  const rawDelegations = ownValue(raw, 'delegations');
  const rawSig = ownValue(raw, 'signature');
  if (
    version !== 1 ||
    typeof issuer !== 'string' ||
    typeof subject !== 'string' ||
    typeof authorizationRoot !== 'string' ||
    (keyringRoot !== undefined && typeof keyringRoot !== 'string') ||
    typeof issuedAt !== 'number' ||
    !Number.isSafeInteger(issuedAt) ||
    Object.is(issuedAt, -0) ||
    typeof expiresAt !== 'number' ||
    !Number.isSafeInteger(expiresAt) ||
    Object.is(expiresAt, -0) ||
    typeof algorithm !== 'string' ||
    (keyId !== undefined && typeof keyId !== 'string') ||
    !Array.isArray(rawDelegations)
  ) {
    throw new Error(
      'Malformed V5 authority envelope.' +
        authorityProblem({
          version, issuer, subject, authorizationRoot, keyringRoot, issuedAt, expiresAt, algorithm, keyId, delegations: rawDelegations,
        }),
    );
  }
  const delegations: KnowledgeDelegationV1[] = [];
  const length = rawDelegations.length;
  for (let index = 0; index < length; index += 1) {
    if (!hasOwn(rawDelegations, String(index))) throw new Error('Malformed V5 delegation.');
    delegations.push(snapshotDelegationForPayload(rawDelegations[index], false, `delegations[${index}].`));
  }
  const signature = requireSignature
    ? snapshotUint8Array(rawSig, 'Malformed V5 authority envelope. signature must be a Uint8Array.', true)
    : rawSig === undefined
      ? new Uint8Array(0)
      : snapshotUint8Array(rawSig, 'Malformed V5 authority envelope. signature must be a Uint8Array.', true);
  return {
    version: 1,
    issuer,
    subject,
    authorizationRoot: authorizationRoot as Digest,
    ...(keyringRoot === undefined ? {} : { keyringRoot: keyringRoot as Digest }),
    issuedAt,
    expiresAt,
    algorithm,
    ...(keyId === undefined ? {} : { keyId }),
    delegations,
    signature,
  };
}

function snapshotQueryResult(raw: unknown): KnowledgeQueryResultV1 {
  if (!isPlainRecord(raw)) throw new Error('Malformed V5 query result.');
  if ('toJSON' in raw) throw new Error('Malformed V5 query result.');
  const cloned = clonePlainJsonValue(raw, new Set(), 'Malformed V5 query result.') as Record<string, unknown>;
  const version = cloned.version;
  const stateRoot = cloned.stateRoot;
  const plan = cloned.plan;
  const planRoot = cloned.planRoot;
  const hits = cloned.hits;
  const resultRoot = cloned.resultRoot;
  if (
    version !== 1 ||
    !isNonBlankString(stateRoot) ||
    !isPlainRecord(plan) ||
    !isNonBlankString(planRoot) ||
    !Array.isArray(hits) ||
    !isNonBlankString(resultRoot)
  ) {
    throw new Error('Malformed V5 query result.');
  }
  return cloned as unknown as KnowledgeQueryResultV1;
}

function snapshotPolicy(raw: unknown): KnowledgePolicyV1 {
  if (!isPlainRecord(raw)) throw new Error('Malformed V5 authority policy.');
  const version = ownValue(raw, 'version');
  const defaultEffect = ownValue(raw, 'default');
  if (version !== 1 || (defaultEffect !== 'allow' && defaultEffect !== 'deny')) {
    throw new Error('Unsupported V5 policy.');
  }
  const rawRules = ownValue(raw, 'rules');
  if (rawRules === undefined) {
    return { version: 1, default: defaultEffect };
  }
  if (!Array.isArray(rawRules)) {
    throw new Error('Malformed V5 authority policy.');
  }
  const rules: KnowledgePolicyRuleV1[] = [];
  const length = rawRules.length;
  for (let index = 0; index < length; index += 1) {
    if (!hasOwn(rawRules, String(index))) {
      throw new Error('Malformed V5 authority policy.');
    }
    const rawRule = rawRules[index];
    if (!isPlainRecord(rawRule)) {
      throw new Error('Malformed V5 authority policy.');
    }
    const effect = ownValue(rawRule, 'effect');
    const action = ownValue(rawRule, 'action');
    const principal = ownValue(rawRule, 'principal');
    const kind = ownValue(rawRule, 'kind');
    if (
      (effect !== 'allow' && effect !== 'deny') ||
      (action !== 'query' && action !== 'read')
    ) {
      throw new Error('Invalid V5 policy rule.');
    }
    if (principal !== undefined && (typeof principal !== 'string' || principal.length === 0)) {
      throw new Error('Invalid V5 policy principal.');
    }
    if (kind !== undefined && (typeof kind !== 'string' || kind.length === 0)) {
      throw new Error('Invalid V5 policy kind.');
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

function snapshotAuthorizationResult(raw: unknown): KnowledgeAuthorizationResultV1 {
  if (!isPlainRecord(raw)) throw new Error('Malformed V5 authorization result.');
  if ('toJSON' in raw) throw new Error('Malformed V5 authorization result.');
  const cloned = clonePlainJsonValue(raw, new Set()) as Record<string, unknown>;
  const stateRoot = cloned.stateRoot;
  const authorizationRoot = cloned.authorizationRoot;
  const principal = cloned.principal;
  const action = cloned.action;
  if (
    !isNonBlankString(stateRoot) ||
    !isNonBlankString(authorizationRoot) ||
    !isNonBlankString(principal) ||
    (action !== 'query' && action !== 'read')
  ) {
    throw new Error('Malformed V5 authorization result.');
  }
  return cloned as unknown as KnowledgeAuthorizationResultV1;
}

function clonePlainJsonValue(
  value: unknown,
  seen: Set<object>,
  errorMessage = 'Malformed V5 authorization result.',
): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(errorMessage);
    return value;
  }
  if (value === undefined) return undefined;
  if (typeof value !== 'object') throw new Error(errorMessage);
  if (seen.has(value)) throw new Error(errorMessage);
  if ('toJSON' in value) throw new Error(errorMessage);
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const length = value.length;
      const out = new Array<unknown>(length);
      for (let i = 0; i < length; i += 1) {
        if (!hasOwn(value, String(i))) throw new Error(errorMessage);
        out[i] = clonePlainJsonValue(value[i], seen, errorMessage);
      }
      return out;
    }
    if (!isPlainRecord(value)) throw new Error(errorMessage);
    const out: Record<string, unknown> =
      Object.getPrototypeOf(value) === null ? Object.create(null) : {};
    for (const key of Object.keys(value)) {
      Object.defineProperty(out, key, {
        value: clonePlainJsonValue(value[key], seen, errorMessage),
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

function resolveVerifiedImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): KnowledgeImageV5 {
  const binary = trySnapshotBinaryInput(input);
  if (binary !== null) return mountKnowledgeImageV5(binary);
  if (!isKnowledgeImage(input)) throw new Error('Malformed V5 knowledge image.');
  const rawBytes = ownValue(input, 'bytes');
  const bytes = snapshotUint8Array(rawBytes, 'Malformed V5 knowledge image.', false);
  const stateRoot = ownValue(input, 'stateRoot');
  const hasCommit = hasOwn(input, 'commit');
  const commit = hasCommit ? (input as unknown as Record<string, unknown>).commit : undefined;
  const mounted = mountKnowledgeImageV5(bytes);
  if (stateRoot !== mounted.stateRoot) throw new Error('V5 authority image state root mismatch.');
  if (hasCommit && commit !== undefined) {
    if (!isPlainRecord(commit) || !hasOwn(commit, 'policyRoot') || commit.policyRoot !== mounted.commit.policyRoot) {
      throw new Error('V5 authority image policy root mismatch.');
    }
  }
  return mounted;
}

function validateVerificationOptions(
  options: KnowledgeAuthorityVerificationOptionsV1 | KnowledgeAuthorityAsyncVerificationOptionsV1,
): SnapshotSyncOptions | SnapshotAsyncOptions {
  if (!isPlainRecord(options)) {
    throw new Error('Malformed V5 authority verification options.');
  }
  if (!hasOwn(options, 'now') || !hasOwn(options, 'resolveKey') || !hasOwn(options, 'verifySignature')) {
    throw new Error('Malformed V5 authority verification options.');
  }
  const now = options.now;
  const resolveKey = options.resolveKey;
  const verifySignature = options.verifySignature;
  if (typeof resolveKey !== 'function' || typeof verifySignature !== 'function') {
    throw new Error('Malformed V5 authority verification options.');
  }
  const expectedKeyringRoot = hasOwn(options, 'expectedKeyringRoot') ? options.expectedKeyringRoot : undefined;
  if (expectedKeyringRoot !== undefined && !isStrictDigest(expectedKeyringRoot)) {
    throw new Error('Malformed V5 authority verification options.');
  }
  const rawMaxDepth = hasOwn(options, 'maxDelegationDepth') ? options.maxDelegationDepth : undefined;
  const maxDepth = rawMaxDepth === undefined ? MAX_DELEGATION_DEPTH : rawMaxDepth;
  if (!isNonNegativeSafeInteger(maxDepth) || maxDepth > MAX_DELEGATION_DEPTH) {
    throw new Error('V5 authority delegation depth exceeds the limit.');
  }
  return {
    now: now as number,
    expectedKeyringRoot,
    maxDepth,
    resolveKey: resolveKey as KnowledgeAuthorityVerificationOptionsV1['resolveKey'],
    verifySignature: verifySignature as KnowledgeAuthorityAsyncVerificationOptionsV1['verifySignature'],
  };
}

function snapshotAuthorityEnvelope(
  envelope: KnowledgeAuthorityEnvelopeV1,
  now: number,
  maxDepth: number,
): {
  envelope: KnowledgeAuthorityEnvelopeV1;
  envelopePayload: Uint8Array;
  envelopeRoot: Digest;
  delegations: Array<{ delegation: KnowledgeDelegationV1; payload: Uint8Array }>;
} {
  if (!isPlainRecord(envelope)) throw new Error('Malformed V5 authority envelope.');
  const version = ownValue(envelope, 'version');
  const issuer = ownValue(envelope, 'issuer');
  const subject = ownValue(envelope, 'subject');
  const authorizationRoot = ownValue(envelope, 'authorizationRoot');
  const algorithm = ownValue(envelope, 'algorithm');
  const keyId = ownValue(envelope, 'keyId');
  const keyringRoot = ownValue(envelope, 'keyringRoot');
  const rawDelegations = ownValue(envelope, 'delegations');
  const rawSignature = ownValue(envelope, 'signature');
  if (
    version !== 1 ||
    !isNonBlankString(issuer) ||
    !isNonBlankString(subject) ||
    !isNonBlankString(authorizationRoot) ||
    !isNonBlankString(algorithm) ||
    (keyId !== undefined && !isNonBlankString(keyId)) ||
    (keyringRoot !== undefined && !isStrictDigest(keyringRoot)) ||
    !Array.isArray(rawDelegations)
  ) {
    throw new Error(
      'Malformed V5 authority envelope.' +
        authorityProblem({
          version, issuer, subject, authorizationRoot, algorithm, keyId, keyringRoot, delegations: rawDelegations,
        }),
    );
  }
  const signature = snapshotUint8Array(rawSignature, `Malformed V5 authority envelope. ${SIGNATURE_PROBLEM}`, false);
  if (keyringRoot !== undefined) digestBytes(keyringRoot);

  const issuedAt = ownValue(envelope, 'issuedAt');
  const expiresAt = ownValue(envelope, 'expiresAt');
  if (
    !isNonNegativeSafeInteger(now) ||
    !isNonNegativeSafeInteger(issuedAt) ||
    !isNonNegativeSafeInteger(expiresAt) ||
    issuedAt > now ||
    now >= expiresAt
  ) {
    throw new Error(
      'V5 authority envelope is outside its validity window.' +
        authorityWindowProblem(now, issuedAt, expiresAt),
    );
  }

  const delegationCount = rawDelegations.length;
  if (delegationCount > maxDepth) throw new Error('V5 authority delegation depth exceeds the limit.');

  const delegations: Array<{ delegation: KnowledgeDelegationV1; payload: Uint8Array }> = [];
  for (let index = 0; index < delegationCount; index += 1) {
    if (!hasOwn(rawDelegations, String(index))) throw new Error('Malformed V5 delegation.');
    const raw = rawDelegations[index];
    if (!isPlainRecord(raw)) throw new Error('Malformed V5 delegation.');
    const at = `delegations[${index}].`;
    const delVersion = ownValue(raw, 'version');
    const delegator = ownValue(raw, 'delegator');
    const delegatee = ownValue(raw, 'delegatee');
    const delAlgorithm = ownValue(raw, 'algorithm');
    const delKeyId = ownValue(raw, 'keyId');
    const delRawSignature = ownValue(raw, 'signature');
    if (
      delVersion !== 1 ||
      !isNonBlankString(delegator) ||
      !isNonBlankString(delegatee) ||
      !isNonBlankString(delAlgorithm) ||
      (delKeyId !== undefined && !isNonBlankString(delKeyId))
    ) {
      throw new Error(
        'Malformed V5 delegation.' +
          authorityProblem({ version: delVersion, delegator, delegatee, algorithm: delAlgorithm, keyId: delKeyId }, at),
      );
    }
    const delSignature = snapshotUint8Array(
      delRawSignature,
      `Malformed V5 delegation. ${at}${SIGNATURE_PROBLEM}`,
      false,
    );
    const delAction = ownValue(raw, 'action');
    const delIssuedAt = ownValue(raw, 'issuedAt');
    const delExpiresAt = ownValue(raw, 'expiresAt');
    if (
      (delAction !== 'query' && delAction !== 'read') ||
      !isNonNegativeSafeInteger(delIssuedAt) ||
      !isNonNegativeSafeInteger(delExpiresAt) ||
      delIssuedAt > now ||
      now >= delExpiresAt
    ) {
      throw new Error(
        'V5 delegation is invalid for this action or time.' +
          (authorityProblem({ action: delAction }, at) || authorityWindowProblem(now, delIssuedAt, delExpiresAt, at)),
      );
    }
    const copy: KnowledgeDelegationV1 = {
      version: 1,
      delegator,
      delegatee,
      action: delAction,
      issuedAt: delIssuedAt,
      expiresAt: delExpiresAt,
      algorithm: delAlgorithm,
      ...(delKeyId !== undefined ? { keyId: delKeyId } : {}),
      signature: delSignature,
    };
    delegations.push({ delegation: copy, payload: encodeDelegationPayload(copy) });
  }

  const envelopeCopy: KnowledgeAuthorityEnvelopeV1 = {
    version: 1,
    issuer,
    subject,
    authorizationRoot: authorizationRoot as Digest,
    ...(keyringRoot !== undefined ? { keyringRoot } : {}),
    issuedAt,
    expiresAt,
    algorithm,
    ...(keyId !== undefined ? { keyId } : {}),
    delegations: delegations.map((entry) => entry.delegation),
    signature,
  };
  const envelopePayload = encodeAuthorityEnvelopePayload(envelopeCopy);
  const envelopeRoot = digestDomain('authority-envelope', canonicalCbor({
    payload: envelopePayload,
    signature: envelopeCopy.signature,
  } as unknown as CborValue));
  return {
    envelope: envelopeCopy,
    envelopePayload,
    envelopeRoot,
    delegations,
  };
}

function verifyPrincipalSignature(
  principal: string,
  algorithm: string,
  keyId: string | undefined,
  message: Uint8Array,
  signature: Uint8Array,
  options: SnapshotSyncOptions,
): void {
  const rawKey = options.resolveKey(principal, algorithm, keyId);
  const key = trySnapshotNonEmptyUint8Array(rawKey);
  if (!key || options.verifySignature(algorithm, key, message.slice(), signature.slice()) !== true) {
    throw new Error(`V5 authority signature verification failed for ${principal}.`);
  }
}

async function verifyPrincipalSignatureAsync(
  principal: string,
  algorithm: string,
  keyId: string | undefined,
  message: Uint8Array,
  signature: Uint8Array,
  options: SnapshotAsyncOptions,
): Promise<void> {
  const rawKey = options.resolveKey(principal, algorithm, keyId);
  const key = trySnapshotNonEmptyUint8Array(rawKey);
  if (!key || (await options.verifySignature(algorithm, key, message.slice(), signature.slice())) !== true) {
    throw new Error(`V5 authority signature verification failed for ${principal}.`);
  }
}

function delegationRootPayload(delegation: KnowledgeDelegationV1): Digest {
  return digestDomain('delegation-payload', encodeDelegationPayload(delegation));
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
  if (!value || typeof value !== 'object') return false;
  if (!ArrayBuffer.isView(value) || !TYPED_ARRAY_TAG_GETTER) return false;
  try {
    return TYPED_ARRAY_TAG_GETTER.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isArrayBufferLike(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  if (!ARRAY_BUFFER_BYTE_LENGTH_GETTER) return false;
  try {
    ARRAY_BUFFER_BYTE_LENGTH_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

function snapshotUint8Array(value: unknown, errorMessage: string, allowEmpty: boolean): Uint8Array {
  if (!isUint8ArrayLike(value)) throw new Error(errorMessage);
  try {
    const backing = TYPED_ARRAY_BUFFER_GETTER
      ? (TYPED_ARRAY_BUFFER_GETTER.call(value) as ArrayBufferLike)
      : value.buffer;
    if (isDetachedArrayBuffer(backing)) throw new Error(errorMessage);
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(value))
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(value))
      : value.byteLength;
    if (!allowEmpty && byteLength === 0) throw new Error(errorMessage);
    const slice = new Uint8Array(backing, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(slice);
    return copy;
  } catch {
    throw new Error(errorMessage);
  }
}

function trySnapshotNonEmptyUint8Array(value: unknown): Uint8Array | null {
  if (!isUint8ArrayLike(value)) return null;
  try {
    const backing = TYPED_ARRAY_BUFFER_GETTER
      ? (TYPED_ARRAY_BUFFER_GETTER.call(value) as ArrayBufferLike)
      : value.buffer;
    if (isDetachedArrayBuffer(backing)) return null;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(value))
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(value))
      : value.byteLength;
    if (byteLength === 0) return null;
    const slice = new Uint8Array(backing, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(slice);
    return copy;
  } catch {
    return null;
  }
}

function trySnapshotBinaryInput(input: unknown): Uint8Array | null {
  if (isUint8ArrayLike(input)) {
    return snapshotUint8Array(input, 'Malformed V5 knowledge image.', false);
  }
  if (isArrayBufferLike(input)) {
    if (isDetachedArrayBuffer(input)) throw new Error('Malformed V5 knowledge image.');
    try {
      const view = new Uint8Array(input);
      if (view.byteLength === 0) throw new Error('Malformed V5 knowledge image.');
      const copy = new Uint8Array(view.byteLength);
      copy.set(view);
      return copy;
    } catch {
      throw new Error('Malformed V5 knowledge image.');
    }
  }
  return null;
}

function isKnowledgeImage(input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): input is KnowledgeImageV5 {
  return typeof input === 'object' && input !== null && !Array.isArray(input) && !isUint8ArrayLike(input) && !isArrayBufferLike(input) && hasOwn(input, 'stateRoot') && hasOwn(input, 'objects');
}

function ownValue(record: object, key: string): unknown {
  return hasOwn(record, key) ? (record as Record<string, unknown>)[key] : undefined;
}

const AUTH_OBJ_TO_STRING = Object.prototype.toString;
const AUTH_DATE_VALUE_OF = Date.prototype.valueOf;
const AUTH_MAP_HAS = Map.prototype.has;
const AUTH_SET_HAS = Set.prototype.has;
const AUTH_WEAK_MAP_HAS = WeakMap.prototype.has;
const AUTH_WEAK_SET_HAS = WeakSet.prototype.has;
const AUTH_REGEXP_EXEC = RegExp.prototype.exec;
const AUTH_PROMISE_THEN = Promise.prototype.then;
const AUTH_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const AUTH_NUMBER_VALUE_OF = Number.prototype.valueOf;
const AUTH_STRING_VALUE_OF = String.prototype.valueOf;
const AUTH_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const AUTH_BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const AUTH_ARRAY_BUFFER_LEN = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const AUTH_SHARED_ARRAY_BUFFER_LEN =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const AUTH_DATA_VIEW_LEN = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const AUTH_WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const AUTH_FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const AUTH_ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const AUTH_SENTINEL = {};
const AUTH_NOOP = () => {};

function hasExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (AUTH_ERROR_IS_ERROR) {
    try {
      if (AUTH_ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (AUTH_OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  try { AUTH_DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { AUTH_MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { AUTH_SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { AUTH_WEAK_MAP_HAS.call(value, AUTH_SENTINEL); return true; } catch { /* not WeakMap */ }
  try { AUTH_WEAK_SET_HAS.call(value, AUTH_SENTINEL); return true; } catch { /* not WeakSet */ }
  try { AUTH_REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { AUTH_PROMISE_THEN.call(value, AUTH_NOOP, AUTH_NOOP); return true; } catch { /* not Promise */ }
  if (AUTH_ARRAY_BUFFER_LEN) {
    try { AUTH_ARRAY_BUFFER_LEN.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (AUTH_SHARED_ARRAY_BUFFER_LEN) {
    try { AUTH_SHARED_ARRAY_BUFFER_LEN.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (AUTH_DATA_VIEW_LEN) {
    try { AUTH_DATA_VIEW_LEN.call(value); return true; } catch { /* not DataView */ }
  }
  try { AUTH_BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { AUTH_NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { AUTH_STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { AUTH_SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (AUTH_BIGINT_VALUE_OF) {
    try { AUTH_BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  if (AUTH_WEAK_REF_DEREF) {
    try { AUTH_WEAK_REF_DEREF.call(value); return true; } catch { /* not WeakRef */ }
  }
  if (AUTH_FINALIZATION_REGISTRY_UNREGISTER) {
    try { AUTH_FINALIZATION_REGISTRY_UNREGISTER.call(value, AUTH_SENTINEL); return true; } catch { /* not FinalizationRegistry */ }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || isUint8ArrayLike(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function hasOwn(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStrictDigest(value: unknown): value is Digest {
  return typeof value === 'string' && SHA256_DIGEST_RE.test(value);
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}
