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
  if (!isPlainInput(input)) {
    throw new Error('V5 exchange export input must be an object.');
  }
  const imagePath = requireNonEmptyString(
    ownProp(input, 'imagePath'),
    'imagePath'
  );
  const to = requireNonEmptyString(ownProp(input, 'to'), 'to');
  const outDir = requireNonEmptyString(ownProp(input, 'outDir'), 'outDir');
  const now = ownProp(input, 'now') as number;
  assertNonNegativeSafeInt(now, 'now');
  const rawTtl = ownProp(input, 'ttlMs');
  const ttl = rawTtl === undefined ? 300_000 : (rawTtl as number);
  assertPositiveSafeInt(ttl, 'ttlMs');
  if (now > Number.MAX_SAFE_INTEGER - ttl) {
    throw new Error('V5 exchange expiresAt exceeds safe integer range.');
  }
  const rawNamespace = ownProp(input, 'namespace');
  if (rawNamespace !== undefined && typeof rawNamespace !== 'string') {
    throw new Error('Malformed V5 exchange namespace.');
  }
  const identity = await loadExchangeIdentity(config);
  const peer = peerByName(config, to);
  const imageBytes = new Uint8Array(await readFile(imagePath));
  const described = describeKnowledgeExchangeArtifactV1(imageBytes);
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: config.identity.principal,
      recipient: peer.principal,
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      ...(rawNamespace === undefined ? {} : { namespace: rawNamespace }),
      algorithm: 'Ed25519',
      keyId: config.identity.keyId,
      ...(identity.keyring.keyringRoot === undefined
        ? {}
        : { keyringRoot: identity.keyring.keyringRoot }),
      nonce: randomNonce(),
      issuedAt: now,
      expiresAt: now + ttl,
    }),
    identity.privateKey,
    globalThis.crypto
  );
  const directory = path.resolve(outDir);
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
  if (!isPlainInput(input)) {
    throw new Error('V5 exchange import input must be an object.');
  }
  const rawDirectory = requireNonEmptyString(
    ownProp(input, 'directory'),
    'directory'
  );
  const now = ownProp(input, 'now') as number;
  assertNonNegativeSafeInt(now, 'now');
  const rawHomeDir = ownProp(input, 'homeDir');
  const homeDir =
    rawHomeDir === undefined
      ? knoloHome()
      : requireNonEmptyString(rawHomeDir, 'homeDir');
  const identity = await loadExchangeIdentity(config);
  const directory = path.resolve(rawDirectory);
  const offerPath = path.join(directory, 'offer.cbor');
  const offerBytes = await readBoundedRegularFile(
    offerPath,
    KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
    'V5 exchange offer',
    'V5 exchange offer exceeds wire size limit.'
  );
  const offer = decodeKnowledgeExchangeOfferV1(offerBytes);
  await assertOfferUnused(homeDir, offer.offerId);
  try {
    await verifyKnowledgeExchangeOfferWithEd25519(
      offer,
      identity.keyring,
      now,
      globalThis.crypto,
      config.identity.principal
    );
    const policy = evaluateReceivePolicy(config.policy.receive, offer);
    if (!policy.ok) throw new Error('V5 exchange policy denied.');
    if (!SHA256.test(offer.sha256))
      throw new Error('Malformed V5 exchange sha256.');
    const imagePath = path.join(directory, `${offer.sha256}.knolo`);
    const maxImageBytes = Math.min(
      config.policy.receive.maxBytes,
      offer.sizeBytes
    );
    const imageBytes = await readBoundedRegularFile(
      imagePath,
      maxImageBytes,
      'V5 exchange artifact',
      'V5 exchange artifact size mismatch.'
    );
    if (imageBytes.length !== offer.sizeBytes)
      throw new Error('V5 exchange artifact size mismatch.');
    const image = await acceptKnowledgeExchangeTransferWithEd25519(
      offer,
      imageBytes,
      identity.keyring,
      new KnowledgeSyncReplayCacheV1(),
      now,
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
      now
    );
  } catch (error) {
    await abandonOfferClaim(homeDir, offer.offerId);
    throw error;
  }
}

async function readBoundedRegularFile(
  filePath: string,
  maxBytes: number,
  label: string,
  sizeErrorMessage: string
): Promise<Uint8Array> {
  const handle = await open(filePath, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new Error(`${label} must be a regular file.`);
    }
    if (info.size > maxBytes) {
      throw new Error(sizeErrorMessage);
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    const chunkSize = Math.min(Math.max(maxBytes + 1, 1), 64 * 1024);
    const buffer = Buffer.allocUnsafe(chunkSize);
    while (true) {
      const remaining = maxBytes - total + 1;
      const toRead = Math.min(chunkSize, remaining);
      const { bytesRead } = await handle.read(buffer, 0, toRead, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) {
        throw new Error(sizeErrorMessage);
      }
      chunks.push(Uint8Array.from(buffer.subarray(0, bytesRead)));
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } finally {
    await handle.close();
  }
}

function isPlainInput(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function requireNonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) {
    throw new Error(`V5 exchange ${label} must be a non-empty string.`);
  }
  return value;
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

function randomNonce(): Uint8Array {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}
