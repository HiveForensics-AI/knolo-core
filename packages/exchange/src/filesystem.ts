import { constants as fsConstants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import * as path from 'node:path';
import { types as utilTypes } from 'node:util';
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
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/u;
const LONE_SURROGATE_RE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;
const READ_CHUNK_BYTES = 65_536;
const READ_OPEN_FLAGS =
  fsConstants.O_RDONLY |
  (fsConstants.O_NOFOLLOW ?? 0) |
  (fsConstants.O_NONBLOCK ?? 0);

const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const STRING_ITER_NEXT = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTO(''.matchAll(/a/g)).next
    : undefined;
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const SENTINEL_OBJ = {};

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortController', 'signal'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
];

function hasExoticBrand(value: object): boolean {
  try {
    if (
      utilTypes.isNativeError(value) ||
      utilTypes.isPromise(value) ||
      utilTypes.isDate(value) ||
      utilTypes.isRegExp(value) ||
      utilTypes.isMap(value) ||
      utilTypes.isSet(value) ||
      utilTypes.isWeakMap(value) ||
      utilTypes.isWeakSet(value) ||
      utilTypes.isMapIterator(value) ||
      utilTypes.isSetIterator(value) ||
      utilTypes.isAnyArrayBuffer(value) ||
      utilTypes.isArrayBufferView(value) ||
      utilTypes.isBoxedPrimitive(value) ||
      utilTypes.isArgumentsObject(value) ||
      utilTypes.isModuleNamespaceObject(value) ||
      utilTypes.isGeneratorObject(value) ||
      utilTypes.isExternal(value)
    ) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function readOwnField(
  record: Record<string, unknown>,
  key: string,
  label: string
): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new Error(`V5 exchange ${label} could not be read.`);
  }
}

function assertValidFsPath(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    CONTROL_CHAR_RE.test(value) ||
    LONE_SURROGATE_RE.test(value)
  ) {
    throw new Error(`V5 exchange ${label} must be a valid file path.`);
  }
  return value;
}

async function assertDirectoryNotSymlink(
  dirPath: string,
  label: string,
  mustExist: boolean
): Promise<void> {
  let info;
  try {
    info = await lstat(dirPath);
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? (error as { code?: unknown }).code
        : undefined;
    if (!mustExist && code === 'ENOENT') return;
    throw error;
  }
  if (info.isSymbolicLink()) {
    throw new Error(`V5 exchange ${label} must not be a symbolic link.`);
  }
  if (!info.isDirectory()) {
    throw new Error(`V5 exchange ${label} must be a directory.`);
  }
}

async function assertTargetFileNotSymlink(
  filePath: string,
  label: string
): Promise<void> {
  let info;
  try {
    info = await lstat(filePath);
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? (error as { code?: unknown }).code
        : undefined;
    if (code === 'ENOENT') return;
    throw error;
  }
  if (info.isSymbolicLink()) {
    throw new Error(`V5 exchange ${label} must not be a symbolic link.`);
  }
}

async function readRegularFileNoFollowBounded(
  filePath: string,
  maxBytes: number,
  label: string,
  sizeLimitMessage: string,
  expectedExactSize?: number
): Promise<Uint8Array> {
  const pre = await lstat(filePath, { bigint: true });
  if (pre.isSymbolicLink()) {
    throw new Error(`V5 exchange ${label} must not be a symbolic link.`);
  }
  if (!pre.isFile()) {
    throw new Error(`V5 exchange ${label} must be a regular file.`);
  }
  const handle = await open(filePath, READ_OPEN_FLAGS);
  try {
    const info = await handle.stat({ bigint: true });
    if (!info.isFile()) {
      throw new Error(`V5 exchange ${label} must be a regular file.`);
    }
    if (info.dev !== pre.dev || info.ino !== pre.ino) {
      throw new Error(`V5 exchange ${label} changed while opening.`);
    }
    if (info.size > BigInt(maxBytes)) {
      throw new Error(sizeLimitMessage);
    }
    if (
      expectedExactSize !== undefined &&
      info.size !== BigInt(expectedExactSize)
    ) {
      throw new Error('V5 exchange artifact size mismatch.');
    }
    const chunkSize = Math.min(Math.max(maxBytes + 1, 1024), READ_CHUNK_BYTES);
    const scratch = Buffer.alloc(chunkSize);
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const toRead = Math.min(
        scratch.length,
        Math.max(1, maxBytes - total + 1)
      );
      const { bytesRead } = await handle.read(scratch, 0, toRead, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) {
        throw new Error(sizeLimitMessage);
      }
      chunks.push(Uint8Array.from(scratch.subarray(0, bytesRead)));
    }
    if (expectedExactSize !== undefined && total !== expectedExactSize) {
      throw new Error('V5 exchange artifact size mismatch.');
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } finally {
    await handle.close().catch(() => {});
  }
}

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
  if (!isPlainRecord(input)) {
    throw new Error('V5 exchange export input must be a plain object.');
  }
  const rawNow = readOwnField(input, 'now', 'now');
  const rawTtl = readOwnField(input, 'ttlMs', 'ttlMs');
  const rawImagePath = readOwnField(input, 'imagePath', 'imagePath');
  const rawTo = readOwnField(input, 'to', 'to');
  const rawOutDir = readOwnField(input, 'outDir', 'outDir');
  const rawNamespace = readOwnField(input, 'namespace', 'namespace');

  assertNonNegativeSafeInt(rawNow, 'now');
  const ttl = rawTtl === undefined ? 300_000 : rawTtl;
  assertPositiveSafeInt(ttl, 'ttlMs');
  if (rawNow > Number.MAX_SAFE_INTEGER - ttl) {
    throw new Error('V5 exchange expiresAt exceeds safe integer range.');
  }
  const imagePath = assertValidFsPath(rawImagePath, 'imagePath');
  const outDir = assertValidFsPath(rawOutDir, 'outDir');
  if (typeof rawTo !== 'string' || !rawTo.trim()) {
    throw new Error('V5 exchange peer name must be a non-empty string.');
  }
  if (rawNamespace !== undefined && typeof rawNamespace !== 'string') {
    throw new Error('V5 exchange namespace must be a string.');
  }
  const directory = path.resolve(outDir);
  await assertDirectoryNotSymlink(directory, 'outDir', false);

  const identity = await loadExchangeIdentity(config);
  const peer = peerByName(config, rawTo);
  const imageBytes = await readRegularFileNoFollowBounded(
    imagePath,
    KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
    'artifact',
    'V5 exchange artifact exceeds wire size limit.'
  );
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
      issuedAt: rawNow,
      expiresAt: rawNow + ttl,
    }),
    identity.privateKey,
    globalThis.crypto
  );
  const offerOutPath = path.join(directory, 'offer.cbor');
  const artifactOutPath = path.join(directory, `${offer.sha256}.knolo`);
  await assertTargetFileNotSymlink(offerOutPath, 'offer.cbor');
  await assertTargetFileNotSymlink(artifactOutPath, 'artifact');
  await writeBytesAtomic(offerOutPath, encodeKnowledgeExchangeOfferV1(offer));
  await writeBytesAtomic(artifactOutPath, imageBytes);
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
  if (!isPlainRecord(input)) {
    throw new Error('V5 exchange import input must be a plain object.');
  }
  const rawNow = readOwnField(input, 'now', 'now');
  const rawDirectory = readOwnField(input, 'directory', 'directory');
  const rawHomeDir = readOwnField(input, 'homeDir', 'homeDir');

  assertNonNegativeSafeInt(rawNow, 'now');
  const inputDirectory = assertValidFsPath(rawDirectory, 'directory');
  const homeDir =
    rawHomeDir === undefined
      ? knoloHome()
      : assertValidFsPath(rawHomeDir, 'homeDir');

  const identity = await loadExchangeIdentity(config);
  const directory = path.resolve(inputDirectory);
  await assertDirectoryNotSymlink(directory, 'directory', true);

  const offerPath = path.join(directory, 'offer.cbor');
  const offerBytes = await readRegularFileNoFollowBounded(
    offerPath,
    KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
    'offer',
    'V5 exchange offer exceeds wire size limit.'
  );
  const offer = decodeKnowledgeExchangeOfferV1(offerBytes);
  await assertOfferUnused(homeDir, offer.offerId);
  try {
    await verifyKnowledgeExchangeOfferWithEd25519(
      offer,
      identity.keyring,
      rawNow,
      globalThis.crypto,
      config.identity.principal
    );
    const policy = evaluateReceivePolicy(config.policy.receive, offer);
    if (!policy.ok) throw new Error('V5 exchange policy denied.');
    if (!SHA256.test(offer.sha256))
      throw new Error('Malformed V5 exchange sha256.');
    assertNonNegativeSafeInt(offer.sizeBytes, 'sizeBytes');
    if (offer.sizeBytes > KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1) {
      throw new Error('V5 exchange artifact exceeds wire size limit.');
    }
    const imagePath = path.join(directory, `${offer.sha256}.knolo`);
    const imageBytes = await readRegularFileNoFollowBounded(
      imagePath,
      KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
      'artifact',
      'V5 exchange artifact exceeds wire size limit.',
      offer.sizeBytes
    );
    const image = await acceptKnowledgeExchangeTransferWithEd25519(
      offer,
      imageBytes,
      identity.keyring,
      new KnowledgeSyncReplayCacheV1(),
      rawNow,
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
      rawNow
    );
  } catch (error) {
    await abandonOfferClaim(homeDir, offer.offerId);
    throw error;
  }
}

function assertNonNegativeSafeInt(
  value: unknown,
  label: string
): asserts value is number {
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

function assertPositiveSafeInt(
  value: unknown,
  label: string
): asserts value is number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 1 ||
    Object.is(value, -0)
  ) {
    throw new Error(`V5 exchange ${label} must be a positive safe integer.`);
  }
}

function randomNonce(): Uint8Array {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}
