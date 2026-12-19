import { constants as fsConstants } from 'node:fs';
import { open } from 'node:fs/promises';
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
const READ_CHUNK_BYTES = 65_536;
const OPEN_NONBLOCK_RDONLY =
  fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);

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
  if (!isPlainObject(config)) {
    throw new Error('V5 exchange config must be an object.');
  }
  if (!isPlainObject(input)) {
    throw new Error('V5 exchange export input must be an object.');
  }
  const now = ownProp(input, 'now') as number;
  assertNonNegativeSafeInt(now, 'now');
  const rawTtl = ownProp(input, 'ttlMs');
  const ttl = rawTtl === undefined ? 300_000 : (rawTtl as number);
  assertPositiveSafeInt(ttl, 'ttlMs');
  if (now > Number.MAX_SAFE_INTEGER - ttl) {
    throw new Error('V5 exchange expiresAt exceeds safe integer range.');
  }
  const imagePath = assertPathString(ownProp(input, 'imagePath'), 'imagePath');
  const to = assertNonEmptyString(ownProp(input, 'to'), 'to');
  const outDir = assertPathString(ownProp(input, 'outDir'), 'outDir');
  const rawNamespace = ownProp(input, 'namespace');
  const namespace =
    rawNamespace === undefined
      ? undefined
      : assertNonEmptyString(rawNamespace, 'namespace');
  const identity = await loadExchangeIdentity(config);
  const peer = peerByName(config, to);
  const imageBytes = await readRegularFilePinned(imagePath, 'image');
  const described = describeKnowledgeExchangeArtifactV1(imageBytes);
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: config.identity.principal,
      recipient: peer.principal,
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      ...(namespace === undefined ? {} : { namespace }),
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
  if (!isPlainObject(config)) {
    throw new Error('V5 exchange config must be an object.');
  }
  if (!isPlainObject(input)) {
    throw new Error('V5 exchange import input must be an object.');
  }
  const now = ownProp(input, 'now') as number;
  assertNonNegativeSafeInt(now, 'now');
  const directoryArg = assertPathString(ownProp(input, 'directory'), 'directory');
  const rawHomeDir = ownProp(input, 'homeDir');
  const homeDir =
    rawHomeDir === undefined
      ? knoloHome()
      : assertPathString(rawHomeDir, 'homeDir');
  const identity = await loadExchangeIdentity(config);
  const directory = path.resolve(directoryArg);
  const offerPath = path.join(directory, 'offer.cbor');
  const offerBytes = await readBoundedRegularFile(
    offerPath,
    KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
    'V5 exchange offer exceeds wire size limit.',
    'V5 exchange offer must be a regular file.'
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
    const imageBytes = await readExactRegularFile(
      imagePath,
      offer.sizeBytes,
      'V5 exchange artifact size mismatch.',
      'V5 exchange artifact must be a regular file.'
    );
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

function assertNonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) {
    throw new Error(`V5 exchange ${label} must be a non-empty string.`);
  }
  return value;
}

function assertPathString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) {
    throw new Error(`V5 exchange ${label} must be a non-empty string.`);
  }
  return value;
}

async function readRegularFilePinned(
  filePath: string,
  label: string
): Promise<Uint8Array> {
  const handle = await open(filePath, OPEN_NONBLOCK_RDONLY);
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new Error(`V5 exchange ${label} must be a regular file.`);
    }
    return new Uint8Array(await handle.readFile());
  } finally {
    await handle.close();
  }
}

async function readBoundedRegularFile(
  filePath: string,
  maxBytes: number,
  tooLargeMessage: string,
  notFileMessage: string
): Promise<Uint8Array> {
  const handle = await open(filePath, OPEN_NONBLOCK_RDONLY);
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new Error(notFileMessage);
    if (info.size > maxBytes) throw new Error(tooLargeMessage);
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const want = Math.min(READ_CHUNK_BYTES, maxBytes - total + 1);
      const chunk = Buffer.allocUnsafe(want);
      const { bytesRead } = await handle.read(chunk, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) throw new Error(tooLargeMessage);
      chunks.push(
        bytesRead === want
          ? new Uint8Array(chunk.buffer, chunk.byteOffset, bytesRead)
          : new Uint8Array(chunk.subarray(0, bytesRead))
      );
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of chunks) {
      out.set(part, offset);
      offset += part.byteLength;
    }
    if (out.byteLength > maxBytes) throw new Error(tooLargeMessage);
    return out;
  } finally {
    await handle.close();
  }
}

async function readExactRegularFile(
  filePath: string,
  expectedBytes: number,
  mismatchMessage: string,
  notFileMessage: string
): Promise<Uint8Array> {
  const handle = await open(filePath, OPEN_NONBLOCK_RDONLY);
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new Error(notFileMessage);
    if (info.size !== expectedBytes) throw new Error(mismatchMessage);
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const want = Math.min(READ_CHUNK_BYTES, expectedBytes - total + 1);
      const chunk = Buffer.allocUnsafe(want);
      const { bytesRead } = await handle.read(chunk, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > expectedBytes) throw new Error(mismatchMessage);
      chunks.push(
        bytesRead === want
          ? new Uint8Array(chunk.buffer, chunk.byteOffset, bytesRead)
          : new Uint8Array(chunk.subarray(0, bytesRead))
      );
    }
    if (total !== expectedBytes) throw new Error(mismatchMessage);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of chunks) {
      out.set(part, offset);
      offset += part.byteLength;
    }
    return out;
  } finally {
    await handle.close();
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

function randomNonce(): Uint8Array {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}
