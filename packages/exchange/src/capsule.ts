import {
  verifyKnowledgeCapsuleV1,
  verifyKnowledgeExchangeOfferWithEd25519,
  type Ed25519AuthorityKeyringV1,
  type KnowledgeCapsuleV1,
  type KnowledgeExchangeOfferV1,
} from '@knolo/core';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

export async function attachExchangeCapsule(input: {
  offer: KnowledgeExchangeOfferV1;
  capsule: KnowledgeCapsuleV1;
  keyring: Ed25519AuthorityKeyringV1;
  now: number;
  expectedRecipient: string;
}): Promise<KnowledgeCapsuleV1> {
  if (!isRecord(input)) {
    throw new Error('V5 exchange capsule input must be an object.');
  }
  const expectedRecipient = ownProp(input, 'expectedRecipient');
  // Core skips the recipient check when expectedRecipient is undefined, so a
  // caller that leaves it out would accept an offer addressed to anyone.
  if (
    typeof expectedRecipient !== 'string' ||
    expectedRecipient.length === 0
  ) {
    throw new Error('V5 exchange capsule requires an expected recipient.');
  }
  const offer = ownProp(input, 'offer');
  const capsule = ownProp(input, 'capsule') as KnowledgeCapsuleV1;
  const keyring = ownProp(input, 'keyring');
  const now = ownProp(input, 'now') as number;
  if (!isRecord(offer)) {
    throw new Error('V5 exchange capsule offer must be an object.');
  }
  if (!isRecord(keyring)) {
    throw new Error('V5 exchange capsule keyring must be an object.');
  }
  // Snapshot own offer fields before async signature verification so mutating
  // offer.stateRoot while WebCrypto is pending cannot attach a different capsule.
  const verifiedOffer = { ...offer } as unknown as KnowledgeExchangeOfferV1;
  const expectedStateRoot = verifiedOffer.stateRoot;
  await verifyKnowledgeExchangeOfferWithEd25519(
    verifiedOffer,
    keyring as unknown as Ed25519AuthorityKeyringV1,
    now,
    globalThis.crypto,
    expectedRecipient
  );
  return verifyKnowledgeCapsuleV1(capsule, expectedStateRoot);
}
