import { constants } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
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
  assertNonNegativeSafeInt(input.now, 'now');
  const ttl = input.ttlMs ?? 300_000;
  assertPositiveSafeInt(ttl, 'ttlMs');
  if (input.now > Number.MAX_SAFE_INTEGER - ttl) {
    throw new Error('V5 exchange expiresAt exceeds safe integer range.');
  }
  const identity = await loadExchangeIdentity(config);
  const peer = peerByName(config, input.to);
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
  await writeBytesAtomic(
    path.join(directory, 'offer.cbor'),
    encodeKnowledgeExchangeOfferV1(offer)
  );
  await writeBytesAtomic(
    path.join(directory, `${offer.sha256}.knolo`),
    imageBytes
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
  assertNonNegativeSafeInt(input.now, 'now');
  const identity = await loadExchangeIdentity(config);
  const homeDir = input.homeDir ?? knoloHome();
  const directory = path.resolve(input.directory);
  const offer = decodeKnowledgeExchangeOfferV1(
    await readHandoffFile(path.join(directory, 'offer.cbor'), (size) => {
      if (size > KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1)
        throw new Error('V5 exchange offer exceeds wire size limit.');
    })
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
    const imageBytes = await readHandoffFile(imagePath, (size) => {
      if (size !== offer.sizeBytes)
        throw new Error('V5 exchange artifact size mismatch.');
    });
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

function assertPositiveSafeInt(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new Error(`V5 exchange ${label} must be a positive safe integer.`);
  }
}

/**
 * Reads one file from a handoff directory, which may come from an untrusted
 * copy. The size is checked on the open handle before any byte is read, and
 * exactly that many bytes are read from the same handle, so a FIFO, a device,
 * an oversized file, or a file swapped after the check is never buffered.
 */
async function readHandoffFile(
  filePath: string,
  checkSize: (size: number) => void
): Promise<Uint8Array> {
  // O_NONBLOCK keeps open() from waiting for a writer on a FIFO. It does not
  // change reads from a regular file. Windows has no such flag.
  const handle = await open(
    filePath,
    constants.O_RDONLY | (constants.O_NONBLOCK ?? 0)
  );
  try {
    const info = await handle.stat();
    if (!info.isFile())
      throw new Error('V5 exchange handoff entry must be a regular file.');
    checkSize(info.size);
    const bytes = new Uint8Array(info.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(
        bytes,
        offset,
        bytes.length - offset,
        offset
      );
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    const { bytesRead: extra } = await handle.read(
      new Uint8Array(1),
      0,
      1,
      bytes.length
    );
    if (offset !== bytes.length || extra !== 0)
      throw new Error('V5 exchange handoff file changed while it was read.');
    return bytes;
  } finally {
    await handle.close();
  }
}

function randomNonce(): Uint8Array {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}
