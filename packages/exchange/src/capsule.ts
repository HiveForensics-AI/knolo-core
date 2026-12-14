import {
  verifyKnowledgeCapsuleV1,
  verifyKnowledgeExchangeOfferWithEd25519,
  type Ed25519AuthorityKeyringV1,
  type KnowledgeCapsuleV1,
  type KnowledgeExchangeOfferV1,
} from '@knolo/core';

export async function attachExchangeCapsule(input: {
  offer: KnowledgeExchangeOfferV1;
  capsule: KnowledgeCapsuleV1;
  keyring: Ed25519AuthorityKeyringV1;
  now: number;
  expectedRecipient: string;
}): Promise<KnowledgeCapsuleV1> {
  // Core skips the recipient check when expectedRecipient is undefined, so a
  // caller that leaves it out would accept an offer addressed to anyone.
  if (
    typeof input.expectedRecipient !== 'string' ||
    input.expectedRecipient.length === 0
  ) {
    throw new Error('V5 exchange capsule requires an expected recipient.');
  }
  await verifyKnowledgeExchangeOfferWithEd25519(
    input.offer,
    input.keyring,
    input.now,
    globalThis.crypto,
    input.expectedRecipient
  );
  return verifyKnowledgeCapsuleV1(input.capsule, input.offer.stateRoot);
}
