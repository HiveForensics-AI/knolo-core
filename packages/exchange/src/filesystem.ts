import { readFile, stat } from 'node:fs/promises';
import * as path from 'node:path';
import {
  KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
  KnowledgeSyncReplayCacheV1,
  acceptKnowledgeExchangeTransferWithEd25519,
  createKnowledgeExchangeOfferV1,
  decodeKnowledgeExchangeOfferV1,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeOfferV1,
  signKnowledgeExchangeOfferWithEd25519,
  verifyKnowledgeExchangeOfferWithEd25519,
} from '@knolo/core';
import {
  abandonOfferClaim,
  assertOfferUnused,
  commitAcceptedExchange,
  type ExchangePullResult,
} from './client.js';
import { peerByName, type ExchangeConfig } from './config.js';
import { loadExchangeIdentity } from './identity.js';
import { knoloHome } from './paths.js';
import { evaluateReceivePolicy } from './policy.js';
import { writeBytesAtomic } from './store.js';

const SHA256 = /^[0-9a-f]{64}$/;

export type ExchangeExportResult = {
  directory: string;
  offerId: string;
  sha256: string;
  stateRoot: string;
};

export async function exportExchangeDirectory(
  config: ExchangeConfig,
  input: {
    imagePath: string;
    to: string;
    outDir: string;
    now: number;
    ttlMs?: number;
    namespace?: string;
  }
): Promise<ExchangeExportResult> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('V5 exchange export input must be an object.');
  }
  assertNonNegativeSafeInt(input.now, 'now');
  assertNonEmptyPath(input.imagePath, 'imagePath');
  assertNonEmptyPath(input.outDir, 'outDir');
  const ttl = input.ttlMs ?? 300_000;
  assertPositiveSafeInt(ttl, 'ttlMs');
  if (input.now > Number.MAX_SAFE_INTEGER - ttl) {
    throw new Error('V5 exchange expiresAt exceeds safe integer range.');
  }
  const identity = await loadExchangeIdentity(config);
  const peer = peerByName(config, input.to);
  const imageInfo = await stat(input.imagePath);
  if (!imageInfo.isFile()) {
    throw new Error('V5 exchange image path must be a regular file.');
  }
  if (imageInfo.size > KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1) {
    throw new Error('V5 exchange image exceeds wire size limit.');
  }
  const imageBytes = new Uint8Array(await readFile(input.imagePath));
  const described = describeKnowledgeExchangeArtifactV1(imageBytes);
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: config.identity.principal,
      recipient: peer.principal,
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      ...(input.namespace === undefined ? {} : { namespace: input.namespace }),
      algorithm: 'Ed25519',
      keyId: config.identity.keyId,
      ...(identity.keyring.keyringRoot === undefined
        ? {}
        : { keyringRoot: identity.keyring.keyringRoot }),
      nonce: randomNonce(),
      issuedAt: input.now,
      expiresAt: input.now + ttl,
    }),
    identity.privateKey,
    globalThis.crypto
  );
  const directory = path.resolve(input.outDir);
  // The offer is the handoff's pointer to a content-addressed image.
  // Publish that image first so a failed write cannot replace a usable
  // offer with one that references an unavailable artifact.
  await writeBytesAtomic(
    path.join(directory, `${offer.sha256}.knolo`),
    imageBytes
  );
  await writeBytesAtomic(
    path.join(directory, 'offer.cbor'),
    encodeKnowledgeExchangeOfferV1(offer)
  );
  return {
    directory,
    offerId: offer.offerId,
    sha256: offer.sha256,
    stateRoot: described.stateRoot,
  };
}

export async function importExchangeDirectory(
  config: ExchangeConfig,
  input: { directory: string; now: number; homeDir?: string }
): Promise<ExchangePullResult> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('V5 exchange import input must be an object.');
  }
  assertNonNegativeSafeInt(input.now, 'now');
  assertNonEmptyPath(input.directory, 'directory');
  const identity = await loadExchangeIdentity(config);
  const homeDir = input.homeDir ?? knoloHome();
  const directory = path.resolve(input.directory);
  const offerPath = path.join(directory, 'offer.cbor');
  const offerInfo = await stat(offerPath);
  if (!offerInfo.isFile()) {
    throw new Error('V5 exchange offer must be a regular file.');
  }
  if (offerInfo.size > KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1) {
    throw new Error('V5 exchange offer exceeds wire size limit.');
  }
  const offer = decodeKnowledgeExchangeOfferV1(
    new Uint8Array(await readFile(offerPath))
  );
  await assertOfferUnused(homeDir, offer.offerId);
  try {
    await verifyKnowledgeExchangeOfferWithEd25519(
      offer,
      identity.keyring,
      input.now,
      globalThis.crypto,
      config.identity.principal
    );
    const policy = evaluateReceivePolicy(config.policy.receive, offer);
    if (!policy.ok) throw new Error('V5 exchange policy denied.');
    if (!SHA256.test(offer.sha256))
      throw new Error('Malformed V5 exchange sha256.');
    const imagePath = path.join(directory, `${offer.sha256}.knolo`);
    const info = await stat(imagePath);
    if (!info.isFile())
      throw new Error('V5 exchange artifact must be a regular file.');
    if (info.size !== offer.sizeBytes)
      throw new Error('V5 exchange artifact size mismatch.');
    const imageBytes = new Uint8Array(await readFile(imagePath));
    if (imageBytes.length !== offer.sizeBytes)
      throw new Error('V5 exchange artifact size mismatch.');
    const image = await acceptKnowledgeExchangeTransferWithEd25519(
      offer,
      imageBytes,
      identity.keyring,
      new KnowledgeSyncReplayCacheV1(),
      input.now,
      globalThis.crypto,
      config.identity.principal
    );
    return await commitAcceptedExchange(
      config,
      identity,
      offer,
      imageBytes,
      image.stateRoot,
      homeDir,
      input.now
    );
  } catch (error) {
    await abandonOfferClaim(homeDir, offer.offerId);
    throw error;
  }
}

function assertNonNegativeSafeInt(value: number, label: string): void {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    throw new Error(
      `V5 exchange ${label} must be a non-negative safe integer.`
    );
  }
}

function assertNonEmptyPath(value: unknown, label: string): void {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) {
    throw new Error('V5 exchange ' + label + ' must be a non-empty path.');
  }
}

function assertPositiveSafeInt(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new Error(`V5 exchange ${label} must be a positive safe integer.`);
  }
}

function randomNonce(): Uint8Array {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}
