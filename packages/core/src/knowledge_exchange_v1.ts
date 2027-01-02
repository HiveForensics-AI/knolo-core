import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestBytes,
  digestDomain,
  mountKnowledgeImageV5,
  type CborValue,
  type Digest,
  type KnowledgeImageV5,
} from './knowledge_image_v5.js';
import { KnowledgeSyncReplayCacheV1 } from './knowledge_sync_exchange_v5.js';
import { sha256Hex } from './utils/sha256.js';

export const KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 = 1024 * 1024;

export const KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1 = Object.freeze([
  'verified',
  'digest-mismatch',
  'state-root-mismatch',
  'expired',
  'replay',
  'unauthorized-recipient',
  'revoked-key',
  'policy-denied',
  'mount-failed',
  'oversized',
  'interrupted',
] as const);

export type KnowledgeExchangeVerificationCodeV1 =
  (typeof KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1)[number];

export type KnowledgeExchangeOfferV1 = {
  version: 1;
  kind: 'exchange-offer';
  offerId: Digest;
  sender: string;
  recipient: string;
  artifactKind: 'knowledge-image';
  sha256: string;
  stateRoot: Digest;
  sizeBytes: number;
  namespace?: string;
  algorithm: string;
  keyId?: string;
  keyringRoot?: Digest;
  nonce: Uint8Array;
  issuedAt: number;
  expiresAt: number;
  signature: Uint8Array;
};

export type KnowledgeExchangeDecisionV1 = {
  version: 1;
  kind: 'exchange-decision';
  decisionId: Digest;
  decision: 'accept' | 'reject';
  offerId: Digest;
  offerRoot: Digest;
  sender: string;
  recipient: string;
  algorithm: string;
  keyId?: string;
  keyringRoot?: Digest;
  nonce: Uint8Array;
  issuedAt: number;
  expiresAt: number;
  signature: Uint8Array;
};

export type KnowledgeExchangeReceiptV1 = {
  version: 1;
  kind: 'exchange-receipt';
  receiptId: Digest;
  role: 'sender' | 'recipient';
  offerId: Digest;
  decision: 'accept' | 'reject';
  sha256: string;
  stateRoot: Digest;
  sizeBytes: number;
  sender: string;
  recipient: string;
  verification: KnowledgeExchangeVerificationCodeV1;
  policy: string;
  algorithm: string;
  keyId?: string;
  keyringRoot?: Digest;
  nonce: Uint8Array;
  issuedAt: number;
  expiresAt: number;
  signature: Uint8Array;
};

export type KnowledgeExchangeOfferDraftV1 = Omit<
  KnowledgeExchangeOfferV1,
  'version' | 'kind' | 'offerId' | 'signature'
>;

export type KnowledgeExchangeVerificationOptionsV1 = {
  now: number;
  expectedRecipient?: string;
  expectedKeyringRoot?: Digest;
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
  ) => boolean | Promise<boolean>;
};

type PreparedExchange = { payload: Uint8Array };

/** SHA-256, state root, and size for one mounted V5 image. */
export function describeKnowledgeExchangeArtifactV1(imageBytes: Uint8Array): {
  sha256: string;
  stateRoot: Digest;
  sizeBytes: number;
} {
  const bytes = copyNonDetachedUint8Array(imageBytes);
  if (!bytes) throw new Error('V5 exchange artifact bytes are required.');
  let image: KnowledgeImageV5;
  try {
    image = mountKnowledgeImageV5(bytes);
  } catch {
    throw new Error('V5 exchange artifact failed to mount.');
  }
  return {
    sha256: sha256Hex(bytes),
    stateRoot: image.stateRoot,
    sizeBytes: bytes.length,
  };
}

export function createKnowledgeExchangeOfferV1(
  input: KnowledgeExchangeOfferDraftV1
): KnowledgeExchangeOfferV1 {
  if (!isPlainObject(input)) throw malformed('offer', NOT_PLAIN);
  const namespace = ownField(input, 'namespace');
  const keyId = ownField(input, 'keyId');
  const keyringRoot = ownField(input, 'keyringRoot');
  const snap = snapshotOffer(
    {
      version: 1,
      kind: 'exchange-offer',
      offerId: '',
      sender: ownField(input, 'sender'),
      recipient: ownField(input, 'recipient'),
      artifactKind: ownField(input, 'artifactKind'),
      sha256: ownField(input, 'sha256'),
      stateRoot: ownField(input, 'stateRoot'),
      sizeBytes: ownField(input, 'sizeBytes'),
      ...(namespace === undefined ? {} : { namespace }),
      algorithm: ownField(input, 'algorithm'),
      ...(keyId === undefined ? {} : { keyId }),
      ...(keyringRoot === undefined ? {} : { keyringRoot }),
      nonce: ownField(input, 'nonce'),
      issuedAt: ownField(input, 'issuedAt'),
      expiresAt: ownField(input, 'expiresAt'),
      signature: new Uint8Array(),
    },
    false,
    false
  );
  return { ...snap, offerId: expectedOfferId(snap) };
}

export function exchangeOfferPayloadV1(
  offer: KnowledgeExchangeOfferV1
): Uint8Array {
  return offerPayloadFromSnapshot(snapshotOffer(offer, false, false));
}

export function exchangeOfferRootV1(offer: KnowledgeExchangeOfferV1): Digest {
  return offerRootFromSnapshot(snapshotOffer(offer, false, true));
}

export function createKnowledgeExchangeDecisionV1(input: {
  offer: KnowledgeExchangeOfferV1;
  decision: 'accept' | 'reject';
  algorithm: string;
  keyId?: string;
  keyringRoot?: Digest;
  nonce: Uint8Array;
  issuedAt: number;
  expiresAt: number;
}): KnowledgeExchangeDecisionV1 {
  if (!isPlainObject(input)) throw malformed('decision', NOT_PLAIN);
  const offerSnap = snapshotOffer(ownField(input, 'offer'), true, true);
  const keyId = ownField(input, 'keyId');
  const keyringRoot = ownField(input, 'keyringRoot');
  const snap = snapshotDecision(
    {
      version: 1,
      kind: 'exchange-decision',
      decisionId: '',
      decision: ownField(input, 'decision'),
      offerId: offerSnap.offerId,
      offerRoot: offerRootFromSnapshot(offerSnap),
      sender: offerSnap.sender,
      recipient: offerSnap.recipient,
      algorithm: ownField(input, 'algorithm'),
      ...(keyId === undefined ? {} : { keyId }),
      ...(keyringRoot === undefined ? {} : { keyringRoot }),
      nonce: ownField(input, 'nonce'),
      issuedAt: ownField(input, 'issuedAt'),
      expiresAt: ownField(input, 'expiresAt'),
      signature: new Uint8Array(),
    },
    false,
    false
  );
  return { ...snap, decisionId: expectedDecisionId(snap) };
}

export function exchangeDecisionPayloadV1(
  decision: KnowledgeExchangeDecisionV1
): Uint8Array {
  return decisionPayloadFromSnapshot(snapshotDecision(decision, false, false));
}

export function exchangeDecisionRootV1(
  decision: KnowledgeExchangeDecisionV1
): Digest {
  return decisionRootFromSnapshot(snapshotDecision(decision, false, true));
}

export function createKnowledgeExchangeReceiptV1(input: {
  offer: KnowledgeExchangeOfferV1;
  role: 'sender' | 'recipient';
  decision: 'accept' | 'reject';
  verification: KnowledgeExchangeVerificationCodeV1;
  policy: string;
  algorithm: string;
  keyId?: string;
  keyringRoot?: Digest;
  nonce: Uint8Array;
  issuedAt: number;
  expiresAt: number;
}): KnowledgeExchangeReceiptV1 {
  if (!isPlainObject(input)) throw malformed('receipt', NOT_PLAIN);
  const offerSnap = snapshotOffer(ownField(input, 'offer'), true, true);
  const verification = ownField(input, 'verification');
  const decision = ownField(input, 'decision');
  if (verification === 'verified' && decision !== 'accept') {
    throw new Error('V5 exchange receipt cannot record a verified rejection.');
  }
  const keyId = ownField(input, 'keyId');
  const keyringRoot = ownField(input, 'keyringRoot');
  const snap = snapshotReceipt(
    {
      version: 1,
      kind: 'exchange-receipt',
      receiptId: '',
      role: ownField(input, 'role'),
      offerId: offerSnap.offerId,
      decision,
      sha256: offerSnap.sha256,
      stateRoot: offerSnap.stateRoot,
      sizeBytes: offerSnap.sizeBytes,
      sender: offerSnap.sender,
      recipient: offerSnap.recipient,
      verification,
      policy: ownField(input, 'policy'),
      algorithm: ownField(input, 'algorithm'),
      ...(keyId === undefined ? {} : { keyId }),
      ...(keyringRoot === undefined ? {} : { keyringRoot }),
      nonce: ownField(input, 'nonce'),
      issuedAt: ownField(input, 'issuedAt'),
      expiresAt: ownField(input, 'expiresAt'),
      signature: new Uint8Array(),
    },
    false,
    false
  );
  return { ...snap, receiptId: expectedReceiptId(snap) };
}

export function exchangeReceiptPayloadV1(
  receipt: KnowledgeExchangeReceiptV1
): Uint8Array {
  return receiptPayloadFromSnapshot(snapshotReceipt(receipt, false, false));
}

export function exchangeReceiptRootV1(
  receipt: KnowledgeExchangeReceiptV1
): Digest {
  return receiptRootFromSnapshot(snapshotReceipt(receipt, false, true));
}

export async function verifyKnowledgeExchangeOfferV1(
  offer: KnowledgeExchangeOfferV1,
  options: KnowledgeExchangeVerificationOptionsV1
): Promise<void> {
  const opts = snapshotVerificationOptions(options);
  const offerSnap = snapshotOffer(offer, true, true);
  await verifySnapshottedOffer(offerSnap, opts);
}

export async function verifyKnowledgeExchangeDecisionV1(
  offer: KnowledgeExchangeOfferV1,
  decision: KnowledgeExchangeDecisionV1,
  options: KnowledgeExchangeVerificationOptionsV1
): Promise<void> {
  const opts = snapshotVerificationOptions(options);
  const offerSnap = snapshotOffer(offer, true, true);
  const decisionSnap = snapshotDecision(decision, true, true);
  if (
    decisionSnap.offerId !== offerSnap.offerId ||
    decisionSnap.sender !== offerSnap.sender ||
    decisionSnap.recipient !== offerSnap.recipient ||
    decisionSnap.offerRoot !== offerRootFromSnapshot(offerSnap)
  ) {
    throw new Error('V5 exchange decision offer binding mismatch.');
  }
  validateMessageTime(decisionSnap.issuedAt, decisionSnap.expiresAt, opts.now);
  assertKeyring(decisionSnap.keyringRoot, opts.expectedKeyringRoot, 'decision');
  await verifyPreparedSignature(
    decisionSnap.recipient,
    decisionSnap.algorithm,
    decisionSnap.keyId,
    decisionSnap.signature,
    { payload: decisionPayloadFromSnapshot(decisionSnap) },
    opts,
    'V5 exchange decision signature verification failed.'
  );
}

export async function verifyKnowledgeExchangeReceiptV1(
  offer: KnowledgeExchangeOfferV1,
  receipt: KnowledgeExchangeReceiptV1,
  options: KnowledgeExchangeVerificationOptionsV1
): Promise<void> {
  const opts = snapshotVerificationOptions(options);
  const offerSnap = snapshotOffer(offer, true, true);
  const receiptSnap = snapshotReceipt(receipt, true, true);
  if (
    receiptSnap.offerId !== offerSnap.offerId ||
    receiptSnap.sender !== offerSnap.sender ||
    receiptSnap.recipient !== offerSnap.recipient ||
    receiptSnap.sha256 !== offerSnap.sha256 ||
    receiptSnap.stateRoot !== offerSnap.stateRoot ||
    receiptSnap.sizeBytes !== offerSnap.sizeBytes
  ) {
    throw new Error('V5 exchange receipt offer binding mismatch.');
  }
  validateMessageTime(receiptSnap.issuedAt, receiptSnap.expiresAt, opts.now);
  assertKeyring(receiptSnap.keyringRoot, opts.expectedKeyringRoot, 'receipt');
  const principal =
    receiptSnap.role === 'sender' ? receiptSnap.sender : receiptSnap.recipient;
  await verifyPreparedSignature(
    principal,
    receiptSnap.algorithm,
    receiptSnap.keyId,
    receiptSnap.signature,
    { payload: receiptPayloadFromSnapshot(receiptSnap) },
    opts,
    'V5 exchange receipt signature verification failed.'
  );
}

/**
 * Check size, SHA-256, V5 mount, and state root. Does not admit replay.
 * Check order is size, digest, mount, state root.
 */
export function verifyKnowledgeExchangeArtifactV1(
  offer: KnowledgeExchangeOfferV1,
  imageBytes: Uint8Array
): KnowledgeImageV5 {
  const offerSnap = snapshotOffer(offer, true, true);
  const bytes = copyNonDetachedUint8Array(imageBytes);
  if (!bytes) throw new Error('V5 exchange artifact bytes are required.');
  return verifySnapshottedArtifact(offerSnap, bytes);
}

/** Admit one verified offer or decision id. A failed transfer must not call this. */
export function claimKnowledgeExchangeReplayV1(
  cache: KnowledgeSyncReplayCacheV1,
  id: Digest,
  expiresAt: number,
  now: number
): void {
  if (
    !cache ||
    typeof cache !== 'object' ||
    typeof cache.has !== 'function' ||
    typeof cache.acceptVerifiedRequest !== 'function'
  ) {
    throw new Error('V5 exchange replay cache is required.');
  }
  if (typeof id !== 'string') throw new Error('Malformed V5 exchange digest.');
  digestBytes(id);
  if (!isNonNegativeSafeInt(expiresAt))
    throw outsideWindow(`expiresAt ${TIME_RULE}`);
  if (!isNonNegativeSafeInt(now)) throw outsideWindow(`now ${TIME_RULE}`);
  try {
    if (cache.has(id, now)) throw new Error('V5 exchange replay detected.');
    cache.acceptVerifiedRequest({ requestId: id, expiresAt }, now);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('V5 exchange '))
      throw error;
    // Not just /replay/: the full-cache error also names the replay cache.
    if (error instanceof Error && /replay detected/i.test(error.message))
      throw new Error('V5 exchange replay detected.');
    if (error instanceof Error && /validity window/i.test(error.message)) {
      // Another object with these two methods can have its own reason.
      if (now < expiresAt)
        throw new Error('V5 exchange message is outside its validity window.');
      throw outsideWindow(`It expires at ${expiresAt}, and now is ${now}.`);
    }
    if (error instanceof Error && /capacity/i.test(error.message))
      throw new Error('V5 exchange replay cache capacity exhausted.');
    throw error;
  }
}

/**
 * Verify the offer, then the artifact, and only then admit offerId to replay.
 * A digest, mount, or state-root failure leaves the cache unchanged.
 */
export async function acceptKnowledgeExchangeTransferV1(
  offer: KnowledgeExchangeOfferV1,
  imageBytes: Uint8Array,
  options: KnowledgeExchangeVerificationOptionsV1 & {
    replayCache: KnowledgeSyncReplayCacheV1;
  }
): Promise<KnowledgeImageV5> {
  const opts = snapshotVerificationOptions(options);
  const replayCache = ownField(
    options as unknown as Record<string, unknown>,
    'replayCache'
  ) as KnowledgeSyncReplayCacheV1;
  if (
    !replayCache ||
    typeof replayCache !== 'object' ||
    typeof replayCache.has !== 'function' ||
    typeof replayCache.acceptVerifiedRequest !== 'function'
  ) {
    throw new Error('V5 exchange replay cache is required.');
  }
  const offerSnap = snapshotOffer(offer, true, true);
  const bytes = copyNonDetachedUint8Array(imageBytes);
  await verifySnapshottedOffer(offerSnap, opts);
  if (replayCache.has(offerSnap.offerId, opts.now as number))
    throw new Error('V5 exchange replay detected.');
  if (!bytes) throw new Error('V5 exchange artifact bytes are required.');
  const image = verifySnapshottedArtifact(offerSnap, bytes);
  claimKnowledgeExchangeReplayV1(
    replayCache,
    offerSnap.offerId,
    offerSnap.expiresAt,
    opts.now as number
  );
  return image;
}

export function encodeKnowledgeExchangeOfferV1(
  offer: KnowledgeExchangeOfferV1
): Uint8Array {
  const snap = snapshotOffer(offer, true, true);
  return boundedEncode(offerToCbor(snap));
}

export function decodeKnowledgeExchangeOfferV1(
  input: ArrayBufferLike | Uint8Array
): KnowledgeExchangeOfferV1 {
  const record = asRecord(decodeBounded(input));
  assertKeys(record, OFFER_KEYS);
  const offer: KnowledgeExchangeOfferV1 = {
    version: asVersion(record.version),
    kind: asLiteral(record.kind, 'exchange-offer', 'kind'),
    offerId: asDigest(record.offerId),
    sender: asPrincipal(record.sender, 'sender'),
    recipient: asPrincipal(record.recipient, 'recipient'),
    artifactKind: asLiteral(
      record.artifactKind,
      'knowledge-image',
      'artifact kind'
    ),
    sha256: asSha256(record.sha256),
    stateRoot: asDigest(record.stateRoot),
    sizeBytes: asSize(record.sizeBytes),
    ...asOptionalLabel(
      'namespace',
      record.namespace,
      NAMESPACE,
      NAMESPACE_RULE
    ),
    algorithm: asAlgorithm(record.algorithm),
    ...asOptionalLabel('keyId', record.keyId, KEY_ID, KEY_ID_RULE),
    ...asOptionalDigest('keyringRoot', record.keyringRoot),
    nonce: asNonce(record.nonce),
    issuedAt: asSafeNumber(record.issuedAt),
    expiresAt: asSafeNumber(record.expiresAt),
    signature: asSignature(record.signature),
  };
  return snapshotOffer(offer, true, true);
}

export function encodeKnowledgeExchangeDecisionV1(
  decision: KnowledgeExchangeDecisionV1
): Uint8Array {
  const snap = snapshotDecision(decision, true, true);
  return boundedEncode(decisionToCbor(snap));
}

export function decodeKnowledgeExchangeDecisionV1(
  input: ArrayBufferLike | Uint8Array
): KnowledgeExchangeDecisionV1 {
  const record = asRecord(decodeBounded(input));
  assertKeys(record, DECISION_KEYS);
  const decision: KnowledgeExchangeDecisionV1 = {
    version: asVersion(record.version),
    kind: asLiteral(record.kind, 'exchange-decision', 'kind'),
    decisionId: asDigest(record.decisionId),
    decision: asDecision(record.decision),
    offerId: asDigest(record.offerId),
    offerRoot: asDigest(record.offerRoot),
    sender: asPrincipal(record.sender, 'sender'),
    recipient: asPrincipal(record.recipient, 'recipient'),
    algorithm: asAlgorithm(record.algorithm),
    ...asOptionalLabel('keyId', record.keyId, KEY_ID, KEY_ID_RULE),
    ...asOptionalDigest('keyringRoot', record.keyringRoot),
    nonce: asNonce(record.nonce),
    issuedAt: asSafeNumber(record.issuedAt),
    expiresAt: asSafeNumber(record.expiresAt),
    signature: asSignature(record.signature),
  };
  return snapshotDecision(decision, true, true);
}

export function encodeKnowledgeExchangeReceiptV1(
  receipt: KnowledgeExchangeReceiptV1
): Uint8Array {
  const snap = snapshotReceipt(receipt, true, true);
  return boundedEncode(receiptToCbor(snap));
}

export function decodeKnowledgeExchangeReceiptV1(
  input: ArrayBufferLike | Uint8Array
): KnowledgeExchangeReceiptV1 {
  const record = asRecord(decodeBounded(input));
  assertKeys(record, RECEIPT_KEYS);
  const receipt: KnowledgeExchangeReceiptV1 = {
    version: asVersion(record.version),
    kind: asLiteral(record.kind, 'exchange-receipt', 'kind'),
    receiptId: asDigest(record.receiptId),
    role: asRole(record.role),
    offerId: asDigest(record.offerId),
    decision: asDecision(record.decision),
    sha256: asSha256(record.sha256),
    stateRoot: asDigest(record.stateRoot),
    sizeBytes: asSize(record.sizeBytes),
    sender: asPrincipal(record.sender, 'sender'),
    recipient: asPrincipal(record.recipient, 'recipient'),
    verification: asVerification(record.verification),
    policy: asPolicy(record.policy),
    algorithm: asAlgorithm(record.algorithm),
    ...asOptionalLabel('keyId', record.keyId, KEY_ID, KEY_ID_RULE),
    ...asOptionalDigest('keyringRoot', record.keyringRoot),
    nonce: asNonce(record.nonce),
    issuedAt: asSafeNumber(record.issuedAt),
    expiresAt: asSafeNumber(record.expiresAt),
    signature: asSignature(record.signature),
  };
  return snapshotReceipt(receipt, true, true);
}

const PRINCIPAL = /^[\x21-\x7e]{1,256}$/;
const NAMESPACE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const KEY_ID = /^[\x21-\x7e]{1,128}$/;
const ALGORITHM = /^[A-Za-z0-9][A-Za-z0-9.+-]{0,31}$/;
const POLICY = /^[a-z0-9][a-z0-9._:-]{0,63}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;

// The second sentence of an error. The HTTP server of @knolo/exchange picks the
// status from words such as "signature", "replay", "expired" and "keyring" in the
// message, so these sentences must not contain them.
const NOT_PLAIN = 'It must be a plain object.';
const PRINCIPAL_RULE =
  'must be 1 to 256 visible ASCII characters without spaces.';
const NAMESPACE_RULE =
  'namespace must be 1 to 128 ASCII letters, digits or ._:- and start with a letter or digit.';
const KEY_ID_RULE =
  'keyId must be 1 to 128 visible ASCII characters without spaces.';
const ALGORITHM_RULE =
  'algorithm must be 1 to 32 ASCII letters, digits or .+- and start with a letter or digit.';
const POLICY_RULE =
  'policy must be 1 to 64 lowercase ASCII letters, digits or ._:- and start with a letter or digit.';
const SHA256_RULE = 'sha256 must be 64 lowercase hex digits without a prefix.';
const SIZE_RULE = `sizeBytes must be a whole number from 1 to ${Number.MAX_SAFE_INTEGER}.`;
const NONCE_RULE = 'nonce must be a Uint8Array with 1 to 64 bytes.';
const TIME_RULE = `must be a whole number from 0 to ${Number.MAX_SAFE_INTEGER}.`;
const DECISION_RULE = 'decision must be "accept" or "reject".';
const ROLE_RULE = 'role must be "sender" or "recipient".';
const VERIFICATION_RULE =
  'verification must be one of KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1.';

const OFFER_KEYS = [
  'algorithm',
  'artifactKind',
  'expiresAt',
  'issuedAt',
  'keyId',
  'keyringRoot',
  'kind',
  'namespace',
  'nonce',
  'offerId',
  'recipient',
  'sender',
  'sha256',
  'signature',
  'sizeBytes',
  'stateRoot',
  'version',
];
const DECISION_KEYS = [
  'algorithm',
  'decision',
  'decisionId',
  'expiresAt',
  'issuedAt',
  'keyId',
  'keyringRoot',
  'kind',
  'nonce',
  'offerId',
  'offerRoot',
  'recipient',
  'sender',
  'signature',
  'version',
];
const RECEIPT_KEYS = [
  'algorithm',
  'decision',
  'expiresAt',
  'issuedAt',
  'keyId',
  'keyringRoot',
  'kind',
  'nonce',
  'offerId',
  'policy',
  'receiptId',
  'recipient',
  'role',
  'sender',
  'sha256',
  'signature',
  'sizeBytes',
  'stateRoot',
  'verification',
  'version',
];

function offerToCbor(offer: KnowledgeExchangeOfferV1): CborValue {
  return {
    algorithm: offer.algorithm,
    artifactKind: offer.artifactKind,
    expiresAt: offer.expiresAt,
    issuedAt: offer.issuedAt,
    keyId: offer.keyId ?? null,
    keyringRoot: offer.keyringRoot ?? null,
    kind: offer.kind,
    namespace: offer.namespace ?? null,
    nonce: offer.nonce,
    offerId: offer.offerId,
    recipient: offer.recipient,
    sender: offer.sender,
    sha256: offer.sha256,
    signature: offer.signature,
    sizeBytes: offer.sizeBytes,
    stateRoot: offer.stateRoot,
    version: offer.version,
  };
}

function decisionToCbor(decision: KnowledgeExchangeDecisionV1): CborValue {
  return {
    algorithm: decision.algorithm,
    decision: decision.decision,
    decisionId: decision.decisionId,
    expiresAt: decision.expiresAt,
    issuedAt: decision.issuedAt,
    keyId: decision.keyId ?? null,
    keyringRoot: decision.keyringRoot ?? null,
    kind: decision.kind,
    nonce: decision.nonce,
    offerId: decision.offerId,
    offerRoot: decision.offerRoot,
    recipient: decision.recipient,
    sender: decision.sender,
    signature: decision.signature,
    version: decision.version,
  };
}

function receiptToCbor(receipt: KnowledgeExchangeReceiptV1): CborValue {
  return {
    algorithm: receipt.algorithm,
    decision: receipt.decision,
    expiresAt: receipt.expiresAt,
    issuedAt: receipt.issuedAt,
    keyId: receipt.keyId ?? null,
    keyringRoot: receipt.keyringRoot ?? null,
    kind: receipt.kind,
    nonce: receipt.nonce,
    offerId: receipt.offerId,
    policy: receipt.policy,
    receiptId: receipt.receiptId,
    recipient: receipt.recipient,
    role: receipt.role,
    sender: receipt.sender,
    sha256: receipt.sha256,
    signature: receipt.signature,
    sizeBytes: receipt.sizeBytes,
    stateRoot: receipt.stateRoot,
    verification: receipt.verification,
    version: receipt.version,
  };
}

function expectedOfferId(offer: KnowledgeExchangeOfferV1): Digest {
  return digestDomain(
    'exchange-offer-id',
    canonicalCbor({
      artifactKind: offer.artifactKind,
      expiresAt: offer.expiresAt,
      issuedAt: offer.issuedAt,
      namespace: offer.namespace ?? null,
      nonce: offer.nonce,
      recipient: offer.recipient,
      sender: offer.sender,
      sha256: offer.sha256,
      sizeBytes: offer.sizeBytes,
      stateRoot: offer.stateRoot,
      version: 1,
    } as unknown as CborValue)
  );
}

function expectedDecisionId(decision: KnowledgeExchangeDecisionV1): Digest {
  return digestDomain(
    'exchange-decision-id',
    canonicalCbor({
      decision: decision.decision,
      expiresAt: decision.expiresAt,
      issuedAt: decision.issuedAt,
      nonce: decision.nonce,
      offerId: decision.offerId,
      offerRoot: decision.offerRoot,
      recipient: decision.recipient,
      sender: decision.sender,
      version: 1,
    } as unknown as CborValue)
  );
}

function expectedReceiptId(receipt: KnowledgeExchangeReceiptV1): Digest {
  return digestDomain(
    'exchange-receipt-id',
    canonicalCbor({
      decision: receipt.decision,
      expiresAt: receipt.expiresAt,
      issuedAt: receipt.issuedAt,
      nonce: receipt.nonce,
      offerId: receipt.offerId,
      policy: receipt.policy,
      recipient: receipt.recipient,
      role: receipt.role,
      sender: receipt.sender,
      sha256: receipt.sha256,
      sizeBytes: receipt.sizeBytes,
      stateRoot: receipt.stateRoot,
      verification: receipt.verification,
      version: 1,
    } as unknown as CborValue)
  );
}

type SnapshottedVerificationOptions = {
  now: unknown;
  expectedRecipient: unknown;
  expectedKeyringRoot: unknown;
  resolveKey: unknown;
  verifySignature: unknown;
};

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: Record<string, unknown>, key: string): unknown {
  return hasOwn(value, key) ? value[key] : undefined;
}

const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const NOOP_BRAND = (): void => {};
const SENTINEL_TARGET: object = {};

type NodeUtilTypes = {
  isNativeError?: (v: unknown) => boolean;
  isDate?: (v: unknown) => boolean;
  isRegExp?: (v: unknown) => boolean;
  isMap?: (v: unknown) => boolean;
  isSet?: (v: unknown) => boolean;
  isWeakMap?: (v: unknown) => boolean;
  isWeakSet?: (v: unknown) => boolean;
  isPromise?: (v: unknown) => boolean;
  isAnyArrayBuffer?: (v: unknown) => boolean;
  isArrayBufferView?: (v: unknown) => boolean;
  isBoxedPrimitive?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isGeneratorObject?: (v: unknown) => boolean;
  isAsyncFunction?: (v: unknown) => boolean;
  isMapIterator?: (v: unknown) => boolean;
  isSetIterator?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
  isExternal?: (v: unknown) => boolean;
  isCryptoKey?: (v: unknown) => boolean;
  isKeyObject?: (v: unknown) => boolean;
  isProxy?: (v: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => { types?: NodeUtilTypes };
        };
      }
    ).process;
    return typeof proc?.getBuiltinModule === 'function'
      ? proc.getBuiltinModule('node:util')?.types
      : undefined;
  } catch {
    return undefined;
  }
})();

function getGlobalCtor(name: string): { prototype?: object } | undefined {
  const val = (globalThis as Record<string, unknown>)[name];
  return typeof val === 'function'
    ? (val as { prototype?: object })
    : undefined;
}

function getProtoGetter(
  ctor: { prototype?: object } | undefined,
  prop: string
): ((this: unknown) => unknown) | undefined {
  if (!ctor?.prototype) return undefined;
  const fn = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ctor.prototype, prop)?.get;
  return typeof fn === 'function'
    ? (fn as (this: unknown) => unknown)
    : undefined;
}

function getProtoMethod(
  ctor: { prototype?: object } | undefined,
  prop: string
): ((this: unknown, ...args: unknown[]) => unknown) | undefined {
  if (!ctor?.prototype) return undefined;
  const fn = (ctor.prototype as Record<string, unknown>)[prop];
  return typeof fn === 'function'
    ? (fn as (this: unknown, ...args: unknown[]) => unknown)
    : undefined;
}

function collectProtoSymbolGetters(
  ctor: { prototype?: object } | undefined
): Array<(this: unknown) => unknown> {
  if (!ctor?.prototype) return [];
  const out: Array<(this: unknown) => unknown> = [];
  for (const sym of OBJ_GET_OWN_PROPERTY_SYMBOLS(ctor.prototype)) {
    const g = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ctor.prototype, sym)?.get;
    if (typeof g === 'function') out.push(g as (this: unknown) => unknown);
  }
  return out;
}

const HOST_BRAND_SYMBOLS: symbol[] = (() => {
  const syms = new Set<symbol>();
  const makers: Array<() => object> = [
    () =>
      new (
        globalThis as unknown as { EventTarget: new () => object }
      ).EventTarget(),
    () =>
      new (globalThis as unknown as { FormData: new () => object }).FormData(),
    () =>
      new (
        globalThis as unknown as { Request: new (u: string) => object }
      ).Request('https://example.invalid'),
    () =>
      new (
        globalThis as unknown as { Response: new (b: string) => object }
      ).Response(''),
    () => {
      const MC = (
        globalThis as unknown as {
          MessageChannel: new () => {
            port1: object & { close: () => void };
            port2: { close: () => void };
          };
        }
      ).MessageChannel;
      const mc = new MC();
      try {
        return mc.port1;
      } finally {
        mc.port1.close();
        mc.port2.close();
      }
    },
  ];
  for (const make of makers) {
    try {
      for (const s of OBJ_GET_OWN_PROPERTY_SYMBOLS(make())) syms.add(s);
    } catch {
      /* unavailable */
    }
  }
  return [...syms];
})();

function getIntlMethod(
  name: string,
  method: string
): ((this: unknown) => unknown) | undefined {
  const intlObj = (globalThis as { Intl?: Record<string, unknown> }).Intl;
  const ctor = intlObj?.[name] as { prototype?: object } | undefined;
  return getProtoMethod(ctor, method);
}

function getIntlGetter(
  name: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const intlObj = (globalThis as { Intl?: Record<string, unknown> }).Intl;
  const ctor = intlObj?.[name] as { prototype?: object } | undefined;
  return getProtoGetter(ctor, prop);
}

const ALWAYS_BRAND_PROBES: Array<
  [(this: unknown, ...args: unknown[]) => unknown, unknown[]]
> = (() => {
  const entries: Array<
    [((this: unknown, ...args: unknown[]) => unknown) | undefined, unknown[]]
  > = [
    [getProtoMethod(getGlobalCtor('WeakRef'), 'deref'), []],
    [
      getProtoMethod(getGlobalCtor('FinalizationRegistry'), 'unregister'),
      [SENTINEL_TARGET],
    ],
    [getProtoGetter(getGlobalCtor('URL'), 'href'), []],
    [getProtoMethod(getGlobalCtor('URLSearchParams'), 'has'), ['x']],
    [getProtoGetter(getGlobalCtor('AbortSignal'), 'aborted'), []],
    [getProtoGetter(getGlobalCtor('AbortController'), 'signal'), []],
    [getProtoGetter(getGlobalCtor('Blob'), 'size'), []],
    [getProtoMethod(getGlobalCtor('Headers'), 'has'), ['x']],
    [getProtoMethod(getGlobalCtor('FormData'), 'has'), ['x']],
    [getProtoGetter(getGlobalCtor('Request'), 'url'), []],
    [getProtoGetter(getGlobalCtor('Response'), 'status'), []],
    [getProtoGetter(getGlobalCtor('TextEncoder'), 'encoding'), []],
    [getProtoGetter(getGlobalCtor('TextDecoder'), 'encoding'), []],
    [getProtoGetter(getGlobalCtor('DOMException'), 'name'), []],
    [getProtoGetter(getGlobalCtor('ReadableStream'), 'locked'), []],
    [getProtoGetter(getGlobalCtor('WritableStream'), 'locked'), []],
    [getProtoGetter(getGlobalCtor('TransformStream'), 'readable'), []],
    [getProtoGetter(getGlobalCtor('Event'), 'type'), []],
    [getProtoGetter(getGlobalCtor('MessageChannel'), 'port1'), []],
    [getProtoGetter(getGlobalCtor('BroadcastChannel'), 'name'), []],
    [getIntlMethod('Collator', 'resolvedOptions'), []],
    [getIntlMethod('DateTimeFormat', 'resolvedOptions'), []],
    [getIntlMethod('DisplayNames', 'resolvedOptions'), []],
    [getIntlMethod('DurationFormat', 'resolvedOptions'), []],
    [getIntlMethod('ListFormat', 'resolvedOptions'), []],
    [getIntlGetter('Locale', 'baseName'), []],
    [getIntlMethod('NumberFormat', 'resolvedOptions'), []],
    [getIntlMethod('PluralRules', 'resolvedOptions'), []],
    [getIntlMethod('RelativeTimeFormat', 'resolvedOptions'), []],
    [getIntlMethod('Segmenter', 'resolvedOptions'), []],
    [
      (
        OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
  ];
  for (const getter of collectProtoSymbolGetters(getGlobalCtor('Headers'))) {
    entries.push([getter, []]);
  }
  return entries.filter(
    (
      item
    ): item is [(this: unknown, ...args: unknown[]) => unknown, unknown[]] =>
      typeof item[0] === 'function'
  );
})();

const FALLBACK_CORE_PROBES: Array<
  [(this: unknown, ...args: unknown[]) => unknown, unknown[]]
> = (() => {
  const entries: Array<
    [((this: unknown, ...args: unknown[]) => unknown) | undefined, unknown[]]
  > = [
    [getProtoMethod(Date, 'valueOf'), []],
    [getProtoGetter(RegExp, 'source'), []],
    [getProtoGetter(Map, 'size'), []],
    [getProtoGetter(Set, 'size'), []],
    [getProtoMethod(WeakMap, 'has'), [SENTINEL_TARGET]],
    [getProtoMethod(WeakSet, 'has'), [SENTINEL_TARGET]],
    [getProtoMethod(Promise, 'then'), [NOOP_BRAND, NOOP_BRAND]],
    [getProtoGetter(ArrayBuffer, 'byteLength'), []],
    [getProtoGetter(getGlobalCtor('SharedArrayBuffer'), 'byteLength'), []],
    [getProtoGetter(DataView, 'byteLength'), []],
    [getProtoMethod(Boolean, 'valueOf'), []],
    [getProtoMethod(Number, 'valueOf'), []],
    [getProtoMethod(String, 'valueOf'), []],
    [getProtoMethod(Symbol, 'valueOf'), []],
    [getProtoMethod(getGlobalCtor('BigInt'), 'valueOf'), []],
    [
      (
        OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF((function* () {})()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
  ];
  return entries.filter(
    (
      item
    ): item is [(this: unknown, ...args: unknown[]) => unknown, unknown[]] =>
      typeof item[0] === 'function'
  );
})();

const TYPED_ARRAY_TAG_BRAND = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

const SLOT_CLEARED_OBJECTS = new WeakSet<object>();

function withSuppressedStackTrace<T>(fn: () => T): T {
  const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(Error, 'stackTraceLimit');
  if (!desc || desc.writable !== true || typeof desc.value !== 'number') {
    return fn();
  }
  const prev = desc.value;
  try {
    (Error as { stackTraceLimit: number }).stackTraceLimit = 0;
    return fn();
  } finally {
    try {
      (Error as { stackTraceLimit: number }).stackTraceLimit = prev;
    } catch {
      /* ignore */
    }
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  const canCache =
    NODE_UTIL_TYPES !== undefined && NODE_UTIL_TYPES.isProxy?.(value) === false;
  if (canCache && SLOT_CLEARED_OBJECTS.has(value)) return false;

  try {
    for (let i = 0; i < HOST_BRAND_SYMBOLS.length; i += 1) {
      if (REFLECT_APPLY(OBJ_HAS_OWN, value, [HOST_BRAND_SYMBOLS[i]])) {
        return true;
      }
    }
  } catch {
    return true;
  }

  if (NODE_UTIL_TYPES !== undefined) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isDate?.(value) ||
        NODE_UTIL_TYPES.isRegExp?.(value) ||
        NODE_UTIL_TYPES.isMap?.(value) ||
        NODE_UTIL_TYPES.isSet?.(value) ||
        NODE_UTIL_TYPES.isWeakMap?.(value) ||
        NODE_UTIL_TYPES.isWeakSet?.(value) ||
        NODE_UTIL_TYPES.isPromise?.(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        NODE_UTIL_TYPES.isArrayBufferView?.(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isAsyncFunction?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        (OBJ_GET_OWN_PROPERTY_SYMBOLS(value).length > 0 &&
          (NODE_UTIL_TYPES.isCryptoKey?.(value) ||
            NODE_UTIL_TYPES.isKeyObject?.(value)))
      ) {
        return true;
      }
    } catch {
      return true;
    }
  } else {
    try {
      if (value instanceof Error || ArrayBuffer.isView(value)) return true;
    } catch {
      return true;
    }
    if (TYPED_ARRAY_TAG_BRAND) {
      try {
        if (REFLECT_APPLY(TYPED_ARRAY_TAG_BRAND, value, []) !== undefined) {
          return true;
        }
      } catch {
        /* not TypedArray */
      }
    }
  }

  const matched = withSuppressedStackTrace(() => {
    if (NODE_UTIL_TYPES === undefined) {
      for (let i = 0; i < FALLBACK_CORE_PROBES.length; i += 1) {
        const [fn, args] = FALLBACK_CORE_PROBES[i];
        try {
          REFLECT_APPLY(fn, value, args);
          return true;
        } catch {
          /* not this built-in */
        }
      }
    }
    for (let i = 0; i < ALWAYS_BRAND_PROBES.length; i += 1) {
      const [fn, args] = ALWAYS_BRAND_PROBES[i];
      try {
        REFLECT_APPLY(fn, value, args);
        return true;
      } catch {
        /* not this built-in */
      }
    }
    return false;
  });
  if (matched) return true;
  if (canCache) SLOT_CLEARED_OBJECTS.add(value);
  return false;
}

function isPlainObjectCore(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  let proto: object | null;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTOTYPE_OF(value) as object | null;
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasBuiltinBrand(value);
}

const typedArrayCopyWithin = (
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype) as {
    copyWithin?: (target: number, start: number, end?: number) => unknown;
  }
).copyWithin;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return isPlainObjectCore(value);
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  try {
    return typeof arrayBufferByteLengthGetter?.call(value) === 'number';
  } catch {
    return false;
  }
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !sharedArrayBufferByteLengthGetter ||
    !value ||
    typeof value !== 'object'
  ) {
    return false;
  }
  try {
    return typeof sharedArrayBufferByteLengthGetter.call(value) === 'number';
  } catch {
    return false;
  }
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (!ArrayBuffer.isView(value)) return false;
  try {
    return typedArrayTagGetter?.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function assertAttachedArrayBuffer(buf: ArrayBuffer): void {
  arrayBufferSlice.call(buf, 0, 0);
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!isUint8Array(value)) return null;
  try {
    if (typeof typedArrayCopyWithin === 'function') {
      REFLECT_APPLY(typedArrayCopyWithin, value, [0, 0, 0]);
    }
    const buffer = typedArrayBufferGetter
      ? (REFLECT_APPLY(typedArrayBufferGetter, value, []) as ArrayBufferLike)
      : value.buffer;
    if (isArrayBuffer(buffer)) {
      assertAttachedArrayBuffer(buffer);
    } else if (!isSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(REFLECT_APPLY(typedArrayByteOffsetGetter, value, []))
      : value.byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(REFLECT_APPLY(typedArrayByteLengthGetter, value, []))
      : value.byteLength;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

function copyBinaryInput(value: unknown): Uint8Array | null {
  const fromU8 = copyNonDetachedUint8Array(value);
  if (fromU8) return fromU8;
  if (isArrayBuffer(value)) {
    try {
      assertAttachedArrayBuffer(value);
      const view = new Uint8Array(value);
      const copy = new Uint8Array(view.byteLength);
      copy.set(view);
      return copy;
    } catch {
      return null;
    }
  }
  if (isSharedArrayBuffer(value)) {
    const view = new Uint8Array(value);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
  }
  return null;
}

function malformed(label: string, reason: string): Error {
  return new Error(`Malformed V5 exchange ${label}. ${reason}`);
}

function requireDigestString(value: unknown, label = 'digest'): Digest {
  if (typeof value !== 'string') {
    throw malformed(
      label,
      `${label} must be "sha256-" and 64 lowercase hex digits.`
    );
  }
  digestBytes(value);
  return value;
}

function snapshotVerificationOptions(
  options: unknown
): SnapshottedVerificationOptions {
  if (!isPlainObject(options)) {
    throw new Error('V5 exchange verification options must be an object.');
  }
  return {
    now: ownField(options, 'now'),
    expectedRecipient: ownField(options, 'expectedRecipient'),
    expectedKeyringRoot: ownField(options, 'expectedKeyringRoot'),
    resolveKey: ownField(options, 'resolveKey'),
    verifySignature: ownField(options, 'verifySignature'),
  };
}

function offerPayloadFromSnapshot(offer: KnowledgeExchangeOfferV1): Uint8Array {
  return canonicalCbor({
    algorithm: offer.algorithm,
    artifactKind: offer.artifactKind,
    expiresAt: offer.expiresAt,
    issuedAt: offer.issuedAt,
    keyId: offer.keyId ?? null,
    keyringRoot: offer.keyringRoot ?? null,
    kind: offer.kind,
    namespace: offer.namespace ?? null,
    nonce: offer.nonce,
    offerId: offer.offerId,
    recipient: offer.recipient,
    sender: offer.sender,
    sha256: offer.sha256,
    sizeBytes: offer.sizeBytes,
    stateRoot: offer.stateRoot,
    version: offer.version,
  } as unknown as CborValue);
}

function offerRootFromSnapshot(offer: KnowledgeExchangeOfferV1): Digest {
  return digestDomain(
    'exchange-offer',
    canonicalCbor({
      payload: offerPayloadFromSnapshot(offer),
      signature: offer.signature,
    } as unknown as CborValue)
  );
}

function decisionPayloadFromSnapshot(
  decision: KnowledgeExchangeDecisionV1
): Uint8Array {
  return canonicalCbor({
    algorithm: decision.algorithm,
    decision: decision.decision,
    decisionId: decision.decisionId,
    expiresAt: decision.expiresAt,
    issuedAt: decision.issuedAt,
    keyId: decision.keyId ?? null,
    keyringRoot: decision.keyringRoot ?? null,
    kind: decision.kind,
    nonce: decision.nonce,
    offerId: decision.offerId,
    offerRoot: decision.offerRoot,
    recipient: decision.recipient,
    sender: decision.sender,
    version: decision.version,
  } as unknown as CborValue);
}

function decisionRootFromSnapshot(
  decision: KnowledgeExchangeDecisionV1
): Digest {
  return digestDomain(
    'exchange-decision',
    canonicalCbor({
      payload: decisionPayloadFromSnapshot(decision),
      signature: decision.signature,
    } as unknown as CborValue)
  );
}

function receiptPayloadFromSnapshot(
  receipt: KnowledgeExchangeReceiptV1
): Uint8Array {
  return canonicalCbor({
    algorithm: receipt.algorithm,
    decision: receipt.decision,
    expiresAt: receipt.expiresAt,
    issuedAt: receipt.issuedAt,
    keyId: receipt.keyId ?? null,
    keyringRoot: receipt.keyringRoot ?? null,
    kind: receipt.kind,
    nonce: receipt.nonce,
    offerId: receipt.offerId,
    policy: receipt.policy,
    receiptId: receipt.receiptId,
    recipient: receipt.recipient,
    role: receipt.role,
    sender: receipt.sender,
    sha256: receipt.sha256,
    sizeBytes: receipt.sizeBytes,
    stateRoot: receipt.stateRoot,
    verification: receipt.verification,
    version: receipt.version,
  } as unknown as CborValue);
}

function receiptRootFromSnapshot(receipt: KnowledgeExchangeReceiptV1): Digest {
  return digestDomain(
    'exchange-receipt',
    canonicalCbor({
      payload: receiptPayloadFromSnapshot(receipt),
      signature: receipt.signature,
    } as unknown as CborValue)
  );
}

function snapshotOffer(
  raw: unknown,
  requireSignature: boolean,
  requireSignatureType: boolean
): KnowledgeExchangeOfferV1 {
  if (!isPlainObject(raw)) throw malformed('offer', NOT_PLAIN);
  const version = ownField(raw, 'version');
  const kind = ownField(raw, 'kind');
  const artifactKind = ownField(raw, 'artifactKind');
  if (version !== 1) throw malformed('offer', 'version must be 1.');
  if (kind !== 'exchange-offer')
    throw malformed('offer', 'kind must be "exchange-offer".');
  if (artifactKind !== 'knowledge-image')
    throw malformed('offer', 'artifactKind must be "knowledge-image".');
  const sender = ownField(raw, 'sender');
  const recipient = ownField(raw, 'recipient');
  const sha256 = ownField(raw, 'sha256');
  const stateRoot = ownField(raw, 'stateRoot');
  const sizeBytes = ownField(raw, 'sizeBytes');
  const namespace = ownField(raw, 'namespace');
  const algorithm = ownField(raw, 'algorithm');
  const keyId = ownField(raw, 'keyId');
  const keyringRoot = ownField(raw, 'keyringRoot');
  const rawNonce = ownField(raw, 'nonce');
  const issuedAt = ownField(raw, 'issuedAt');
  const expiresAt = ownField(raw, 'expiresAt');
  const rawSignature = ownField(raw, 'signature');
  const offerId = ownField(raw, 'offerId');

  asPrincipalValue(sender, 'sender');
  asPrincipalValue(recipient, 'recipient');
  if (typeof sha256 !== 'string' || !SHA256_HEX.test(sha256))
    throw malformed('sha256', SHA256_RULE);
  const validStateRoot = requireDigestString(stateRoot, 'stateRoot');
  asSizeValue(sizeBytes);
  if (
    namespace !== undefined &&
    (typeof namespace !== 'string' || !NAMESPACE.test(namespace))
  ) {
    throw malformed('namespace', NAMESPACE_RULE);
  }
  asAlgorithmValue(algorithm);
  if (
    keyId !== undefined &&
    (typeof keyId !== 'string' || !KEY_ID.test(keyId))
  ) {
    throw malformed('keyId', KEY_ID_RULE);
  }
  const validKeyringRoot =
    keyringRoot !== undefined
      ? requireDigestString(keyringRoot, 'keyringRoot')
      : undefined;
  const nonce = copyNonDetachedUint8Array(rawNonce);
  if (!nonce || nonce.length < 1 || nonce.length > 64) {
    throw malformed('nonce', NONCE_RULE);
  }
  validateWindow(issuedAt, expiresAt);

  let signature: Uint8Array;
  if (requireSignature) {
    const copied = copyNonDetachedUint8Array(rawSignature);
    if (!copied || copied.length === 0) {
      throw new Error('V5 exchange message must be signed.');
    }
    signature = copied;
  } else if (requireSignatureType) {
    const copied = copyNonDetachedUint8Array(rawSignature);
    if (!copied) {
      throw new Error('V5 exchange message must be signed.');
    }
    signature = copied;
  } else if (rawSignature !== undefined) {
    const copied = copyNonDetachedUint8Array(rawSignature);
    if (!copied) throw new Error('Malformed V5 exchange offer.');
    signature = copied;
  } else {
    signature = new Uint8Array();
  }

  const snap: KnowledgeExchangeOfferV1 = {
    version: 1,
    kind: 'exchange-offer',
    offerId: typeof offerId === 'string' ? offerId : '',
    sender: sender as string,
    recipient: recipient as string,
    artifactKind: 'knowledge-image',
    sha256,
    stateRoot: validStateRoot,
    sizeBytes: sizeBytes as number,
    ...(namespace === undefined ? {} : { namespace }),
    algorithm: algorithm as string,
    ...(keyId === undefined ? {} : { keyId }),
    ...(validKeyringRoot === undefined
      ? {}
      : { keyringRoot: validKeyringRoot }),
    nonce,
    issuedAt: issuedAt as number,
    expiresAt: expiresAt as number,
    signature,
  };
  if (requireSignature) {
    if (typeof offerId !== 'string' || offerId !== expectedOfferId(snap)) {
      throw new Error('V5 exchange offer ID mismatch.');
    }
  } else if (offerId !== undefined && typeof offerId !== 'string') {
    throw malformed('offer', 'offerId must be a string.');
  }
  return snap;
}

function snapshotDecision(
  raw: unknown,
  requireSignature: boolean,
  requireSignatureType: boolean
): KnowledgeExchangeDecisionV1 {
  if (!isPlainObject(raw)) throw malformed('decision', NOT_PLAIN);
  const version = ownField(raw, 'version');
  const kind = ownField(raw, 'kind');
  const decision = ownField(raw, 'decision');
  if (version !== 1) throw malformed('decision', 'version must be 1.');
  if (kind !== 'exchange-decision')
    throw malformed('decision', 'kind must be "exchange-decision".');
  if (decision !== 'accept' && decision !== 'reject')
    throw malformed('decision', DECISION_RULE);
  const offerId = requireDigestString(ownField(raw, 'offerId'), 'offerId');
  const offerRoot = requireDigestString(
    ownField(raw, 'offerRoot'),
    'offerRoot'
  );
  const sender = ownField(raw, 'sender');
  const recipient = ownField(raw, 'recipient');
  const algorithm = ownField(raw, 'algorithm');
  const keyId = ownField(raw, 'keyId');
  const keyringRoot = ownField(raw, 'keyringRoot');
  const rawNonce = ownField(raw, 'nonce');
  const issuedAt = ownField(raw, 'issuedAt');
  const expiresAt = ownField(raw, 'expiresAt');
  const rawSignature = ownField(raw, 'signature');
  const decisionId = ownField(raw, 'decisionId');

  asPrincipalValue(sender, 'sender');
  asPrincipalValue(recipient, 'recipient');
  asAlgorithmValue(algorithm);
  if (
    keyId !== undefined &&
    (typeof keyId !== 'string' || !KEY_ID.test(keyId))
  ) {
    throw malformed('keyId', KEY_ID_RULE);
  }
  const validKeyringRoot =
    keyringRoot !== undefined
      ? requireDigestString(keyringRoot, 'keyringRoot')
      : undefined;
  const nonce = copyNonDetachedUint8Array(rawNonce);
  if (!nonce || nonce.length < 1 || nonce.length > 64) {
    throw malformed('nonce', NONCE_RULE);
  }
  validateWindow(issuedAt, expiresAt);

  let signature: Uint8Array;
  if (requireSignature) {
    const copied = copyNonDetachedUint8Array(rawSignature);
    if (!copied || copied.length === 0) {
      throw new Error('V5 exchange message must be signed.');
    }
    signature = copied;
  } else if (requireSignatureType) {
    const copied = copyNonDetachedUint8Array(rawSignature);
    if (!copied) {
      throw new Error('V5 exchange message must be signed.');
    }
    signature = copied;
  } else if (rawSignature !== undefined) {
    const copied = copyNonDetachedUint8Array(rawSignature);
    if (!copied) throw new Error('Malformed V5 exchange decision.');
    signature = copied;
  } else {
    signature = new Uint8Array();
  }

  const snap: KnowledgeExchangeDecisionV1 = {
    version: 1,
    kind: 'exchange-decision',
    decisionId: typeof decisionId === 'string' ? decisionId : '',
    decision,
    offerId,
    offerRoot,
    sender: sender as string,
    recipient: recipient as string,
    algorithm: algorithm as string,
    ...(keyId === undefined ? {} : { keyId }),
    ...(validKeyringRoot === undefined
      ? {}
      : { keyringRoot: validKeyringRoot }),
    nonce,
    issuedAt: issuedAt as number,
    expiresAt: expiresAt as number,
    signature,
  };
  if (requireSignature) {
    if (
      typeof decisionId !== 'string' ||
      decisionId !== expectedDecisionId(snap)
    ) {
      throw new Error('V5 exchange decision ID mismatch.');
    }
  } else if (decisionId !== undefined && typeof decisionId !== 'string') {
    throw malformed('decision', 'decisionId must be a string.');
  }
  return snap;
}

function snapshotReceipt(
  raw: unknown,
  requireSignature: boolean,
  requireSignatureType: boolean
): KnowledgeExchangeReceiptV1 {
  if (!isPlainObject(raw)) throw malformed('receipt', NOT_PLAIN);
  const version = ownField(raw, 'version');
  const kind = ownField(raw, 'kind');
  const role = ownField(raw, 'role');
  const decision = ownField(raw, 'decision');
  const verification = ownField(raw, 'verification');
  if (version !== 1) throw malformed('receipt', 'version must be 1.');
  if (kind !== 'exchange-receipt')
    throw malformed('receipt', 'kind must be "exchange-receipt".');
  if (role !== 'sender' && role !== 'recipient')
    throw malformed('receipt', ROLE_RULE);
  if (decision !== 'accept' && decision !== 'reject')
    throw malformed('receipt', DECISION_RULE);
  if (
    typeof verification !== 'string' ||
    !KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1.includes(
      verification as KnowledgeExchangeVerificationCodeV1
    )
  ) {
    throw malformed('receipt', VERIFICATION_RULE);
  }
  if (verification === 'verified' && decision !== 'accept') {
    throw new Error('V5 exchange receipt cannot record a verified rejection.');
  }
  const offerId = requireDigestString(ownField(raw, 'offerId'), 'offerId');
  const sha256 = ownField(raw, 'sha256');
  if (typeof sha256 !== 'string' || !SHA256_HEX.test(sha256)) {
    throw malformed('sha256', SHA256_RULE);
  }
  const stateRoot = requireDigestString(
    ownField(raw, 'stateRoot'),
    'stateRoot'
  );
  const sizeBytes = ownField(raw, 'sizeBytes');
  const sender = ownField(raw, 'sender');
  const recipient = ownField(raw, 'recipient');
  const policy = ownField(raw, 'policy');
  const algorithm = ownField(raw, 'algorithm');
  const keyId = ownField(raw, 'keyId');
  const keyringRoot = ownField(raw, 'keyringRoot');
  const rawNonce = ownField(raw, 'nonce');
  const issuedAt = ownField(raw, 'issuedAt');
  const expiresAt = ownField(raw, 'expiresAt');
  const rawSignature = ownField(raw, 'signature');
  const receiptId = ownField(raw, 'receiptId');

  asSizeValue(sizeBytes);
  asPrincipalValue(sender, 'sender');
  asPrincipalValue(recipient, 'recipient');
  asPolicyValue(policy);
  asAlgorithmValue(algorithm);
  if (
    keyId !== undefined &&
    (typeof keyId !== 'string' || !KEY_ID.test(keyId))
  ) {
    throw malformed('keyId', KEY_ID_RULE);
  }
  const validKeyringRoot =
    keyringRoot !== undefined
      ? requireDigestString(keyringRoot, 'keyringRoot')
      : undefined;
  const nonce = copyNonDetachedUint8Array(rawNonce);
  if (!nonce || nonce.length < 1 || nonce.length > 64) {
    throw malformed('nonce', NONCE_RULE);
  }
  validateWindow(issuedAt, expiresAt);

  let signature: Uint8Array;
  if (requireSignature) {
    const copied = copyNonDetachedUint8Array(rawSignature);
    if (!copied || copied.length === 0) {
      throw new Error('V5 exchange message must be signed.');
    }
    signature = copied;
  } else if (requireSignatureType) {
    const copied = copyNonDetachedUint8Array(rawSignature);
    if (!copied) {
      throw new Error('V5 exchange message must be signed.');
    }
    signature = copied;
  } else if (rawSignature !== undefined) {
    const copied = copyNonDetachedUint8Array(rawSignature);
    if (!copied) throw new Error('Malformed V5 exchange receipt.');
    signature = copied;
  } else {
    signature = new Uint8Array();
  }

  const snap: KnowledgeExchangeReceiptV1 = {
    version: 1,
    kind: 'exchange-receipt',
    receiptId: typeof receiptId === 'string' ? receiptId : '',
    role,
    offerId,
    decision,
    sha256,
    stateRoot,
    sizeBytes: sizeBytes as number,
    sender: sender as string,
    recipient: recipient as string,
    verification: verification as KnowledgeExchangeVerificationCodeV1,
    policy: policy as string,
    algorithm: algorithm as string,
    ...(keyId === undefined ? {} : { keyId }),
    ...(validKeyringRoot === undefined
      ? {}
      : { keyringRoot: validKeyringRoot }),
    nonce,
    issuedAt: issuedAt as number,
    expiresAt: expiresAt as number,
    signature,
  };
  if (requireSignature) {
    if (
      typeof receiptId !== 'string' ||
      receiptId !== expectedReceiptId(snap)
    ) {
      throw new Error('V5 exchange receipt ID mismatch.');
    }
  } else if (receiptId !== undefined && typeof receiptId !== 'string') {
    throw malformed('receipt', 'receiptId must be a string.');
  }
  return snap;
}

async function verifySnapshottedOffer(
  offerSnap: KnowledgeExchangeOfferV1,
  opts: SnapshottedVerificationOptions
): Promise<void> {
  validateMessageTime(offerSnap.issuedAt, offerSnap.expiresAt, opts.now);
  if (
    opts.expectedRecipient !== undefined &&
    offerSnap.recipient !== opts.expectedRecipient
  ) {
    throw new Error('V5 exchange recipient mismatch.');
  }
  assertKeyring(offerSnap.keyringRoot, opts.expectedKeyringRoot, 'offer');
  await verifyPreparedSignature(
    offerSnap.sender,
    offerSnap.algorithm,
    offerSnap.keyId,
    offerSnap.signature,
    { payload: offerPayloadFromSnapshot(offerSnap) },
    opts,
    'V5 exchange offer signature verification failed.'
  );
}

function verifySnapshottedArtifact(
  offerSnap: KnowledgeExchangeOfferV1,
  bytes: Uint8Array
): KnowledgeImageV5 {
  if (offerSnap.artifactKind !== 'knowledge-image')
    throw new Error('Unsupported V5 exchange artifact kind.');
  if (bytes.length !== offerSnap.sizeBytes)
    throw new Error('V5 exchange artifact size mismatch.');
  if (sha256Hex(bytes) !== offerSnap.sha256)
    throw new Error('V5 exchange artifact digest mismatch.');
  let image: KnowledgeImageV5;
  try {
    image = mountKnowledgeImageV5(bytes);
  } catch {
    throw new Error('V5 exchange artifact failed to mount.');
  }
  if (image.stateRoot !== offerSnap.stateRoot)
    throw new Error('V5 exchange image state root mismatch.');
  return image;
}

async function verifyPreparedSignature(
  principal: string,
  algorithm: string,
  keyId: string | undefined,
  signature: Uint8Array,
  prepared: PreparedExchange,
  options: SnapshottedVerificationOptions,
  failure: string
): Promise<void> {
  if (
    typeof options.resolveKey !== 'function' ||
    typeof options.verifySignature !== 'function'
  ) {
    throw new Error(failure);
  }
  const key = copyNonDetachedUint8Array(
    options.resolveKey(principal, algorithm, keyId)
  );
  const sigCopy = copyNonDetachedUint8Array(signature);
  if (
    !key ||
    key.length === 0 ||
    !sigCopy ||
    (await options.verifySignature(
      algorithm,
      key,
      prepared.payload,
      sigCopy
    )) !== true
  ) {
    throw new Error(failure);
  }
}

function assertKeyring(
  actual: Digest | undefined,
  expected: unknown,
  label: string
): void {
  if (actual !== expected) {
    throw new Error(`V5 exchange ${label} keyring root mismatch.`);
  }
}

function validateWindow(issuedAt: unknown, expiresAt: unknown): void {
  let reason: string;
  if (!isNonNegativeSafeInt(issuedAt)) reason = `issuedAt ${TIME_RULE}`;
  else if (!isNonNegativeSafeInt(expiresAt)) reason = `expiresAt ${TIME_RULE}`;
  else if (issuedAt >= expiresAt)
    reason = 'expiresAt must be later than issuedAt.';
  else return;
  throw new Error(`Invalid V5 exchange message window. ${reason}`);
}

function validateMessageTime(
  issuedAt: number,
  expiresAt: number,
  now: unknown
): void {
  if (!isNonNegativeSafeInt(now)) throw outsideWindow(`now ${TIME_RULE}`);
  if (issuedAt > now || now >= expiresAt) {
    throw outsideWindow(
      `It was issued at ${issuedAt} and expires at ${expiresAt}, and now is ${now}.`
    );
  }
}

function outsideWindow(reason: string): Error {
  return new Error(
    `V5 exchange message is outside its validity window. ${reason}`
  );
}

function boundedEncode(value: CborValue): Uint8Array {
  const bytes = canonicalCbor(value);
  if (bytes.length > KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1) {
    throw new Error('V5 exchange wire message exceeds the size limit.');
  }
  return bytes;
}

function decodeBounded(input: ArrayBufferLike | Uint8Array): CborValue {
  const bytes = copyBinaryInput(input);
  if (!bytes) {
    throw new Error('Malformed V5 exchange wire bytes.');
  }
  if (bytes.length > KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1) {
    throw new Error('V5 exchange wire message exceeds the size limit.');
  }
  return decodeCanonicalCbor(bytes);
}

function asRecord(value: CborValue | undefined): Record<string, CborValue> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value instanceof Uint8Array
  ) {
    throw new Error('Malformed V5 exchange wire map.');
  }
  return value as Record<string, CborValue>;
}

function assertKeys(
  record: Record<string, CborValue>,
  required: string[]
): void {
  const allowed = new Set(required);
  const keys = Object.keys(record);
  if (
    keys.length !== required.length ||
    required.some(
      (key) => !Object.prototype.hasOwnProperty.call(record, key)
    ) ||
    keys.some((key) => !allowed.has(key))
  ) {
    throw new Error('Malformed V5 exchange wire fields.');
  }
}

function asText(value: CborValue | undefined, label: string): string {
  if (typeof value !== 'string' || !value)
    throw new Error(`Malformed V5 exchange ${label}.`);
  return value;
}

function asLiteral<T extends string>(
  value: CborValue | undefined,
  expected: T,
  label: string
): T {
  return asText(value, label) === expected
    ? expected
    : (() => {
        throw new Error(`Malformed V5 exchange ${label}.`);
      })();
}

function asVersion(value: CborValue | undefined): 1 {
  return asSafeNumber(value) === 1
    ? 1
    : (() => {
        throw new Error('Unsupported V5 exchange wire version.');
      })();
}

function asSafeNumber(value: CborValue | undefined): number {
  const number = typeof value === 'bigint' ? Number(value) : value;
  if (
    typeof number !== 'number' ||
    !Number.isSafeInteger(number) ||
    Object.is(number, -0)
  ) {
    throw new Error('Malformed V5 exchange wire integer.');
  }
  return number;
}

function asPrincipal(value: CborValue | undefined, label: string): string {
  const text = asText(value, label);
  asPrincipalValue(text, label);
  return text;
}

function asPrincipalValue(value: unknown, label: string): void {
  if (typeof value !== 'string' || !PRINCIPAL.test(value))
    throw malformed(label, `${label} ${PRINCIPAL_RULE}`);
}

function asSha256(value: CborValue | undefined): string {
  const text = asText(value, 'sha256');
  if (!SHA256_HEX.test(text)) throw malformed('sha256', SHA256_RULE);
  return text;
}

function asDigest(value: CborValue | undefined): Digest {
  const text = asText(value, 'digest');
  digestBytes(text);
  return text;
}

function asSize(value: CborValue | undefined): number {
  const number = asSafeNumber(value);
  asSizeValue(number);
  return number;
}

function asSizeValue(value: unknown): void {
  if (!isNonNegativeSafeInt(value) || value < 1) {
    throw malformed('size', SIZE_RULE);
  }
}

function asAlgorithm(value: CborValue | undefined): string {
  const text = asText(value, 'algorithm');
  asAlgorithmValue(text);
  return text;
}

function asAlgorithmValue(value: unknown): void {
  if (typeof value !== 'string' || !ALGORITHM.test(value))
    throw malformed('algorithm', ALGORITHM_RULE);
}

function asNonce(value: CborValue | undefined): Uint8Array {
  const copied = copyNonDetachedUint8Array(value);
  if (!copied || copied.length < 1 || copied.length > 64)
    throw malformed('nonce', NONCE_RULE);
  return copied;
}

function asSignature(value: CborValue | undefined): Uint8Array {
  const copied = copyNonDetachedUint8Array(value);
  if (!copied || copied.length === 0) {
    throw new Error('V5 exchange message must be signed.');
  }
  return copied;
}

function asDecision(value: CborValue | undefined): 'accept' | 'reject' {
  const text = asText(value, 'decision');
  if (text !== 'accept' && text !== 'reject')
    throw malformed('decision', DECISION_RULE);
  return text;
}

function asRole(value: CborValue | undefined): 'sender' | 'recipient' {
  const text = asText(value, 'role');
  if (text !== 'sender' && text !== 'recipient')
    throw malformed('receipt', ROLE_RULE);
  return text;
}

function asVerification(
  value: CborValue | undefined
): KnowledgeExchangeVerificationCodeV1 {
  const text = asText(value, 'verification');
  if (
    !KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1.includes(
      text as KnowledgeExchangeVerificationCodeV1
    )
  ) {
    throw malformed('receipt', VERIFICATION_RULE);
  }
  return text as KnowledgeExchangeVerificationCodeV1;
}

function asPolicy(value: CborValue | undefined): string {
  const text = asText(value, 'policy');
  asPolicyValue(text);
  return text;
}

function asPolicyValue(value: unknown): void {
  if (typeof value !== 'string' || !POLICY.test(value))
    throw malformed('policy', POLICY_RULE);
}

function asOptionalLabel(
  key: string,
  value: CborValue | undefined,
  pattern: RegExp,
  rule: string
): Record<string, string | undefined> {
  if (value === null) return {};
  if (typeof value !== 'string' || !pattern.test(value))
    throw malformed(key, rule);
  return { [key]: value };
}

function asOptionalDigest(
  key: string,
  value: CborValue | undefined
): Record<string, Digest | undefined> {
  if (value === null) return {};
  return { [key]: asDigest(value) };
}
