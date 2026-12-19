import {
  canonicalCbor,
  digestBytes,
  digestDomain,
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
} from './knowledge_image_v5.js';
import {
  verifyKnowledgeAuthorizationResultV5,
  type KnowledgeAuthorizationResultV1,
  type KnowledgePolicyActionV1,
} from './knowledge_policy_v5.js';
import type { KnowledgePolicyV1 } from './knowledge_image_v5.js';
import type { KnowledgeQueryResultV5 } from './knowledge_query_v5.js';

const MAX_DELEGATION_DEPTH = 8;
const SHA256_DIGEST_RE = /^sha256-[0-9a-f]{64}$/;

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
  resolveKey: (
    principal: string,
    algorithm: string,
    keyId?: string
  ) => Uint8Array | undefined;
  verifySignature: (
    algorithm: string,
    key: Uint8Array,
    message: Uint8Array,
    signature: Uint8Array
  ) => boolean;
  maxDelegationDepth?: number;
  expectedKeyringRoot?: Digest;
};

export type KnowledgeAuthorityAsyncVerificationOptionsV1 = Omit<
  KnowledgeAuthorityVerificationOptionsV1,
  'verifySignature'
> & {
  verifySignature: (
    algorithm: string,
    key: Uint8Array,
    message: Uint8Array,
    signature: Uint8Array
  ) => boolean | Promise<boolean>;
};

// A payload helper reads its input directly, so a missing input or a
// missing delegations list is reported with the envelope or delegation
// message instead of a TypeError.
function assertPayloadEnvelope(envelope: unknown): void {
  if (
    !envelope ||
    typeof envelope !== 'object' ||
    Array.isArray(envelope) ||
    !Array.isArray((envelope as { delegations?: unknown }).delegations)
  ) {
    throw new Error('Malformed V5 authority envelope.');
  }
}

function assertPayloadDelegation(delegation: unknown): void {
  if (
    !delegation ||
    typeof delegation !== 'object' ||
    Array.isArray(delegation)
  ) {
    throw new Error('Malformed V5 delegation.');
  }
}

export function authorityEnvelopePayloadV1(
  envelope: KnowledgeAuthorityEnvelopeV1
): Uint8Array {
  assertPayloadEnvelope(envelope);
  return canonicalCbor({
    algorithm: envelope.algorithm,
    authorizationRoot: envelope.authorizationRoot,
    delegations: envelope.delegations.map((delegation) =>
      delegationRootPayload(delegation)
    ),
    expiresAt: envelope.expiresAt,
    issuedAt: envelope.issuedAt,
    issuer: envelope.issuer,
    subject: envelope.subject,
    version: envelope.version,
    ...(envelope.keyringRoot === undefined
      ? {}
      : { keyringRoot: envelope.keyringRoot }),
    ...(envelope.keyId === undefined ? {} : { keyId: envelope.keyId }),
  } as unknown as CborValue);
}

export function delegationPayloadV1(
  delegation: KnowledgeDelegationV1
): Uint8Array {
  assertPayloadDelegation(delegation);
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

export function authorityEnvelopeRootV1(
  envelope: KnowledgeAuthorityEnvelopeV1
): Digest {
  return digestDomain(
    'authority-envelope',
    canonicalCbor({
      payload: authorityEnvelopePayloadV1(envelope),
      signature: envelope.signature,
    } as unknown as CborValue)
  );
}

export function delegationRootV1(delegation: KnowledgeDelegationV1): Digest {
  return digestDomain(
    'delegation',
    canonicalCbor({
      payload: delegationPayloadV1(delegation),
      signature: delegation.signature,
    } as unknown as CborValue)
  );
}

export function verifyKnowledgeAuthorityEnvelopeV5(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV5,
  policy: KnowledgePolicyV1,
  authorization: KnowledgeAuthorizationResultV1,
  envelope: KnowledgeAuthorityEnvelopeV1,
  options: KnowledgeAuthorityVerificationOptionsV1
): KnowledgeAuthorityVerificationV1 {
  const { now, expectedKeyringRoot, maxDepth } =
    validateVerificationOptions(options);
  const image = resolveVerifiedImage(input);
  const snapshot = snapshotAuthorityEnvelope(envelope, now, maxDepth);
  verifyKnowledgeAuthorizationResultV5(
    image,
    queryResult,
    policy,
    authorization
  );
  if (
    authorization.stateRoot !== image.stateRoot ||
    snapshot.envelope.authorizationRoot !== authorization.authorizationRoot
  )
    throw new Error('V5 authority authorization root mismatch.');
  if (snapshot.envelope.keyringRoot !== expectedKeyringRoot)
    throw new Error('V5 authority keyring root mismatch.');
  if (snapshot.envelope.subject !== authorization.principal)
    throw new Error(
      'V5 authority subject does not match the authorization principal.'
    );

  for (let index = 0; index < snapshot.delegations.length; index += 1) {
    if (snapshot.delegations[index].delegation.action !== authorization.action)
      throw new Error('V5 delegation is invalid for this action or time.');
  }
  verifyPrincipalSignature(
    snapshot.envelope.issuer,
    snapshot.envelope.algorithm,
    snapshot.envelope.keyId,
    snapshot.envelopePayload,
    snapshot.envelope.signature,
    options
  );
  let previous = snapshot.envelope.issuer;
  for (let index = 0; index < snapshot.delegations.length; index += 1) {
    const { delegation, payload } = snapshot.delegations[index];
    if (delegation.delegator !== previous)
      throw new Error('V5 delegation chain is discontinuous.');
    verifyPrincipalSignature(
      delegation.delegator,
      delegation.algorithm,
      delegation.keyId,
      payload,
      delegation.signature,
      options
    );
    previous = delegation.delegatee;
  }
  if (snapshot.delegations.length > 0 && previous !== snapshot.envelope.subject)
    throw new Error(
      'V5 delegation chain does not reach the authority subject.'
    );
  return {
    valid: true,
    envelopeRoot: snapshot.envelopeRoot,
    issuer: snapshot.envelope.issuer,
    subject: snapshot.envelope.subject,
    authorizationRoot: snapshot.envelope.authorizationRoot,
    ...(snapshot.envelope.keyringRoot === undefined
      ? {}
      : { keyringRoot: snapshot.envelope.keyringRoot }),
    delegationDepth: snapshot.delegations.length,
  };
}

export async function verifyKnowledgeAuthorityEnvelopeV5Async(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
  queryResult: KnowledgeQueryResultV5,
  policy: KnowledgePolicyV1,
  authorization: KnowledgeAuthorizationResultV1,
  envelope: KnowledgeAuthorityEnvelopeV1,
  options: KnowledgeAuthorityAsyncVerificationOptionsV1
): Promise<KnowledgeAuthorityVerificationV1> {
  const { now, expectedKeyringRoot, maxDepth } =
    validateVerificationOptions(options);
  const image = resolveVerifiedImage(input);
  const snapshot = snapshotAuthorityEnvelope(envelope, now, maxDepth);
  verifyKnowledgeAuthorizationResultV5(
    image,
    queryResult,
    policy,
    authorization
  );
  if (
    authorization.stateRoot !== image.stateRoot ||
    snapshot.envelope.authorizationRoot !== authorization.authorizationRoot
  )
    throw new Error('V5 authority authorization root mismatch.');
  if (snapshot.envelope.keyringRoot !== expectedKeyringRoot)
    throw new Error('V5 authority keyring root mismatch.');
  if (snapshot.envelope.subject !== authorization.principal)
    throw new Error(
      'V5 authority subject does not match the authorization principal.'
    );

  for (let index = 0; index < snapshot.delegations.length; index += 1) {
    if (snapshot.delegations[index].delegation.action !== authorization.action)
      throw new Error('V5 delegation is invalid for this action or time.');
  }
  await verifyPrincipalSignatureAsync(
    snapshot.envelope.issuer,
    snapshot.envelope.algorithm,
    snapshot.envelope.keyId,
    snapshot.envelopePayload,
    snapshot.envelope.signature,
    options
  );
  let previous = snapshot.envelope.issuer;
  for (let index = 0; index < snapshot.delegations.length; index += 1) {
    const { delegation, payload } = snapshot.delegations[index];
    if (delegation.delegator !== previous)
      throw new Error('V5 delegation chain is discontinuous.');
    await verifyPrincipalSignatureAsync(
      delegation.delegator,
      delegation.algorithm,
      delegation.keyId,
      payload,
      delegation.signature,
      options
    );
    previous = delegation.delegatee;
  }
  if (snapshot.delegations.length > 0 && previous !== snapshot.envelope.subject)
    throw new Error(
      'V5 delegation chain does not reach the authority subject.'
    );
  return {
    valid: true,
    envelopeRoot: snapshot.envelopeRoot,
    issuer: snapshot.envelope.issuer,
    subject: snapshot.envelope.subject,
    authorizationRoot: snapshot.envelope.authorizationRoot,
    ...(snapshot.envelope.keyringRoot === undefined
      ? {}
      : { keyringRoot: snapshot.envelope.keyringRoot }),
    delegationDepth: snapshot.delegations.length,
  };
}

function resolveVerifiedImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  if (!isKnowledgeImage(input)) return mountKnowledgeImageV5(input);
  if (!hasOwn(input, 'bytes') || !(input.bytes instanceof Uint8Array))
    throw new Error('Malformed V5 knowledge image.');
  const mounted = mountKnowledgeImageV5(input.bytes);
  if (input.stateRoot !== mounted.stateRoot)
    throw new Error('V5 authority image state root mismatch.');
  if (hasOwn(input, 'commit') && input.commit !== undefined) {
    if (
      !isPlainRecord(input.commit) ||
      !hasOwn(input.commit, 'policyRoot') ||
      input.commit.policyRoot !== mounted.commit.policyRoot
    ) {
      throw new Error('V5 authority image policy root mismatch.');
    }
  }
  return mounted;
}

function validateVerificationOptions(
  options:
    | KnowledgeAuthorityVerificationOptionsV1
    | KnowledgeAuthorityAsyncVerificationOptionsV1
): { now: number; expectedKeyringRoot?: Digest; maxDepth: number } {
  if (
    !isPlainRecord(options) ||
    !hasOwn(options, 'now') ||
    !hasOwn(options, 'resolveKey') ||
    typeof options.resolveKey !== 'function' ||
    !hasOwn(options, 'verifySignature') ||
    typeof options.verifySignature !== 'function'
  ) {
    throw new Error('Malformed V5 authority verification options.');
  }
  const expectedKeyringRoot = hasOwn(options, 'expectedKeyringRoot')
    ? options.expectedKeyringRoot
    : undefined;
  const rawMaxDepth = hasOwn(options, 'maxDelegationDepth')
    ? options.maxDelegationDepth
    : undefined;
  const maxDepth =
    rawMaxDepth === undefined ? MAX_DELEGATION_DEPTH : rawMaxDepth;
  if (
    !Number.isInteger(maxDepth) ||
    maxDepth < 0 ||
    maxDepth > MAX_DELEGATION_DEPTH
  ) {
    throw new Error('V5 authority delegation depth exceeds the limit.');
  }
  return { now: options.now, expectedKeyringRoot, maxDepth };
}

function snapshotAuthorityEnvelope(
  envelope: KnowledgeAuthorityEnvelopeV1,
  now: number,
  maxDepth: number
): {
  envelope: KnowledgeAuthorityEnvelopeV1;
  envelopePayload: Uint8Array;
  envelopeRoot: Digest;
  delegations: Array<{
    delegation: KnowledgeDelegationV1;
    payload: Uint8Array;
  }>;
} {
  validateAuthorityEnvelope(envelope, now);
  if (envelope.delegations.length > maxDepth)
    throw new Error('V5 authority delegation depth exceeds the limit.');
  const delegations: Array<{
    delegation: KnowledgeDelegationV1;
    payload: Uint8Array;
  }> = [];
  for (let index = 0; index < envelope.delegations.length; index += 1) {
    if (!hasOwn(envelope.delegations, String(index)))
      throw new Error('Malformed V5 delegation.');
    const raw = envelope.delegations[index];
    validateDelegationShapeAndWindow(raw, now);
    const copy: KnowledgeDelegationV1 = {
      version: 1,
      delegator: raw.delegator,
      delegatee: raw.delegatee,
      action: raw.action,
      issuedAt: raw.issuedAt,
      expiresAt: raw.expiresAt,
      algorithm: raw.algorithm,
      ...(hasOwn(raw, 'keyId') && raw.keyId !== undefined
        ? { keyId: raw.keyId }
        : {}),
      signature: raw.signature.slice(),
    };
    delegations.push({ delegation: copy, payload: delegationPayloadV1(copy) });
  }
  const envelopeCopy: KnowledgeAuthorityEnvelopeV1 = {
    version: 1,
    issuer: envelope.issuer,
    subject: envelope.subject,
    authorizationRoot: envelope.authorizationRoot,
    ...(hasOwn(envelope, 'keyringRoot') && envelope.keyringRoot !== undefined
      ? { keyringRoot: envelope.keyringRoot }
      : {}),
    issuedAt: envelope.issuedAt,
    expiresAt: envelope.expiresAt,
    algorithm: envelope.algorithm,
    ...(hasOwn(envelope, 'keyId') && envelope.keyId !== undefined
      ? { keyId: envelope.keyId }
      : {}),
    delegations: delegations.map((entry) => entry.delegation),
    signature: envelope.signature.slice(),
  };
  return {
    envelope: envelopeCopy,
    envelopePayload: authorityEnvelopePayloadV1(envelopeCopy),
    envelopeRoot: authorityEnvelopeRootV1(envelopeCopy),
    delegations,
  };
}

function validateAuthorityEnvelope(
  envelope: KnowledgeAuthorityEnvelopeV1,
  now: number
): void {
  if (
    !isPlainRecord(envelope) ||
    !hasOwn(envelope, 'version') ||
    envelope.version !== 1 ||
    !hasOwn(envelope, 'issuer') ||
    !isNonBlankString(envelope.issuer) ||
    !hasOwn(envelope, 'subject') ||
    !isNonBlankString(envelope.subject) ||
    !hasOwn(envelope, 'authorizationRoot') ||
    !isNonBlankString(envelope.authorizationRoot) ||
    !hasOwn(envelope, 'algorithm') ||
    !isNonBlankString(envelope.algorithm) ||
    (hasOwn(envelope, 'keyId') &&
      envelope.keyId !== undefined &&
      !isNonBlankString(envelope.keyId)) ||
    (hasOwn(envelope, 'keyringRoot') &&
      envelope.keyringRoot !== undefined &&
      !isStrictDigest(envelope.keyringRoot)) ||
    !hasOwn(envelope, 'delegations') ||
    !Array.isArray(envelope.delegations) ||
    !hasOwn(envelope, 'signature') ||
    !(envelope.signature instanceof Uint8Array) ||
    envelope.signature.length === 0
  )
    throw new Error('Malformed V5 authority envelope.');
  if (hasOwn(envelope, 'keyringRoot') && envelope.keyringRoot !== undefined)
    digestBytes(envelope.keyringRoot);
  if (
    !isNonNegativeSafeInteger(now) ||
    !hasOwn(envelope, 'issuedAt') ||
    !hasOwn(envelope, 'expiresAt') ||
    !isNonNegativeSafeInteger(envelope.issuedAt) ||
    !isNonNegativeSafeInteger(envelope.expiresAt) ||
    envelope.issuedAt > now ||
    now >= envelope.expiresAt
  )
    throw new Error('V5 authority envelope is outside its validity window.');
}

function validateDelegationShapeAndWindow(
  delegation: KnowledgeDelegationV1,
  now: number
): void {
  if (
    !isPlainRecord(delegation) ||
    !hasOwn(delegation, 'version') ||
    delegation.version !== 1 ||
    !hasOwn(delegation, 'delegator') ||
    !isNonBlankString(delegation.delegator) ||
    !hasOwn(delegation, 'delegatee') ||
    !isNonBlankString(delegation.delegatee) ||
    !hasOwn(delegation, 'algorithm') ||
    !isNonBlankString(delegation.algorithm) ||
    (hasOwn(delegation, 'keyId') &&
      delegation.keyId !== undefined &&
      !isNonBlankString(delegation.keyId)) ||
    !hasOwn(delegation, 'signature') ||
    !(delegation.signature instanceof Uint8Array) ||
    delegation.signature.length === 0
  )
    throw new Error('Malformed V5 delegation.');
  if (
    !hasOwn(delegation, 'action') ||
    !isNonNegativeSafeInteger(delegation.issuedAt) ||
    !hasOwn(delegation, 'issuedAt') ||
    !hasOwn(delegation, 'expiresAt') ||
    !isNonNegativeSafeInteger(delegation.expiresAt) ||
    delegation.issuedAt > now ||
    now >= delegation.expiresAt
  )
    throw new Error('V5 delegation is invalid for this action or time.');
}

function verifyPrincipalSignature(
  principal: string,
  algorithm: string,
  keyId: string | undefined,
  message: Uint8Array,
  signature: Uint8Array,
  options: KnowledgeAuthorityVerificationOptionsV1
): void {
  const key = options.resolveKey(principal, algorithm, keyId);
  if (
    !(key instanceof Uint8Array) ||
    key.length === 0 ||
    options.verifySignature(algorithm, key, message, signature) !== true
  )
    throw new Error(
      `V5 authority signature verification failed for ${principal}.`
    );
}

async function verifyPrincipalSignatureAsync(
  principal: string,
  algorithm: string,
  keyId: string | undefined,
  message: Uint8Array,
  signature: Uint8Array,
  options: KnowledgeAuthorityAsyncVerificationOptionsV1
): Promise<void> {
  const key = options.resolveKey(principal, algorithm, keyId);
  if (
    !(key instanceof Uint8Array) ||
    key.length === 0 ||
    (await options.verifySignature(algorithm, key, message, signature)) !== true
  )
    throw new Error(
      `V5 authority signature verification failed for ${principal}.`
    );
}

function delegationRootPayload(delegation: KnowledgeDelegationV1): Digest {
  return digestDomain('delegation-payload', delegationPayloadV1(delegation));
}

function isKnowledgeImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): input is KnowledgeImageV5 {
  return (
    typeof input === 'object' &&
    input !== null &&
    !(input instanceof Uint8Array) &&
    !(input instanceof ArrayBuffer) &&
    hasOwn(input, 'stateRoot') &&
    hasOwn(input, 'objects')
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value instanceof Uint8Array
  )
    return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}
