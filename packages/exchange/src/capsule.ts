import {
  verifyKnowledgeCapsuleV1,
  verifyKnowledgeExchangeOfferWithEd25519,
  type Ed25519AuthorityKeyV1,
  type Ed25519AuthorityKeyringV1,
  type KnowledgeCapsuleV1,
  type KnowledgeExchangeOfferV1,
} from '@knolo/core';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function snapshotKeyring(
  raw: Record<string, unknown>
): Ed25519AuthorityKeyringV1 {
  const rawKeys = ownProp(raw, 'keys');
  if (!Array.isArray(rawKeys)) {
    throw new Error('V5 exchange capsule keyring keys must be a dense array.');
  }
  const keys: Ed25519AuthorityKeyV1[] = [];
  for (let i = 0; i < rawKeys.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(rawKeys, i)) {
      throw new Error(
        'V5 exchange capsule keyring keys must be a dense array.'
      );
    }
    const entry = rawKeys[i];
    if (!isPlainRecord(entry)) {
      throw new Error(
        'V5 exchange capsule keyring key entries must be plain objects.'
      );
    }
    const publicKey = ownProp(entry, 'publicKey');
    const clonedKey: Ed25519AuthorityKeyV1 = {
      principal: ownProp(entry, 'principal') as string,
      keyId: ownProp(entry, 'keyId') as string,
      publicKey:
        publicKey instanceof Uint8Array
          ? new Uint8Array(publicKey)
          : (publicKey as Uint8Array),
    };
    if (Object.prototype.hasOwnProperty.call(entry, 'notBefore')) {
      clonedKey.notBefore = entry.notBefore as number | undefined;
    }
    if (Object.prototype.hasOwnProperty.call(entry, 'notAfter')) {
      clonedKey.notAfter = entry.notAfter as number | undefined;
    }
    if (Object.prototype.hasOwnProperty.call(entry, 'revokedAt')) {
      clonedKey.revokedAt = entry.revokedAt as number | undefined;
    }
    keys.push(clonedKey);
  }
  const snapshot: Ed25519AuthorityKeyringV1 = { keys };
  if (Object.prototype.hasOwnProperty.call(raw, 'keyringRoot')) {
    snapshot.keyringRoot = raw.keyringRoot as string | undefined;
  }
  return snapshot;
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
  const now = ownProp(input, 'now');
  if (!isPlainRecord(offer)) {
    throw new Error('V5 exchange capsule offer must be an object.');
  }
  if (!isPlainRecord(keyring)) {
    throw new Error('V5 exchange capsule keyring must be an object.');
  }
  if (
    typeof now !== 'number' ||
    !Number.isSafeInteger(now) ||
    now < 0 ||
    Object.is(now, -0)
  ) {
    throw new Error(
      'V5 exchange capsule now must be a non-negative safe integer.'
    );
  }
  const verifiedKeyring = snapshotKeyring(keyring);
  // Snapshot own offer fields and byte buffers before async signature verification
  // so mutating offer.stateRoot, nonce, or signature while WebCrypto is pending
  // cannot corrupt verification or attach a different capsule.
  const verifiedOffer = { ...offer } as unknown as KnowledgeExchangeOfferV1;
  if (verifiedOffer.nonce instanceof Uint8Array) {
    verifiedOffer.nonce = new Uint8Array(verifiedOffer.nonce);
  }
  if (verifiedOffer.signature instanceof Uint8Array) {
    verifiedOffer.signature = new Uint8Array(verifiedOffer.signature);
  }
  const expectedStateRoot = verifiedOffer.stateRoot;
  await verifyKnowledgeExchangeOfferWithEd25519(
    verifiedOffer,
    verifiedKeyring,
    now,
    globalThis.crypto,
    expectedRecipient
  );
  return verifyKnowledgeCapsuleV1(capsule, expectedStateRoot);
}
