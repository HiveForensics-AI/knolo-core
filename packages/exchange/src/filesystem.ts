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
const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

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
  if (!isPlainRecord(config)) {
    throw new Error('V5 exchange config must be an object.');
  }
  if (!isPlainRecord(input)) {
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
  const imagePath = assertNonEmptyString(
    ownProp(input, 'imagePath'),
    'imagePath'
  );
  const to = assertNonEmptyString(ownProp(input, 'to'), 'to');
  const outDir = assertNonEmptyString(ownProp(input, 'outDir'), 'outDir');
  const rawNamespace = ownProp(input, 'namespace');
  const namespace =
    rawNamespace === undefined
      ? undefined
      : assertNonEmptyString(rawNamespace, 'namespace');
  const snapshotConfig = snapshotExportConfig(config, to);
  const identity = await loadExchangeIdentity(snapshotConfig);
  const peer = peerByName(snapshotConfig, to);
  const imageBytes = new Uint8Array(await readFile(imagePath));
  const described = describeKnowledgeExchangeArtifactV1(imageBytes);
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: snapshotConfig.identity.principal,
      recipient: peer.principal,
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      ...(namespace === undefined ? {} : { namespace }),
      algorithm: 'Ed25519',
      keyId: snapshotConfig.identity.keyId,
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
  if (!isPlainRecord(config)) {
    throw new Error('V5 exchange config must be an object.');
  }
  if (!isPlainRecord(input)) {
    throw new Error('V5 exchange import input must be an object.');
  }
  const now = ownProp(input, 'now') as number;
  assertNonNegativeSafeInt(now, 'now');
  const directoryArg = assertNonEmptyString(
    ownProp(input, 'directory'),
    'directory'
  );
  const rawHomeDir = ownProp(input, 'homeDir');
  const homeDir =
    rawHomeDir === undefined
      ? knoloHome()
      : assertNonEmptyString(rawHomeDir, 'homeDir');
  const snapshotConfig = snapshotImportConfig(config);
  const identity = await loadExchangeIdentity(snapshotConfig);
  const directory = path.resolve(directoryArg);
  const offerPath = path.join(directory, 'offer.cbor');
  const offerInfo = await stat(offerPath);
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
      now,
      globalThis.crypto,
      snapshotConfig.identity.principal
    );
    const policy = evaluateReceivePolicy(snapshotConfig.policy.receive, offer);
    if (!policy.ok) throw new Error('V5 exchange policy denied.');
    if (!SHA256.test(offer.sha256))
      throw new Error('Malformed V5 exchange sha256.');
    const imagePath = path.join(directory, `${offer.sha256}.knolo`);
    const info = await stat(imagePath);
    if (info.size !== offer.sizeBytes)
      throw new Error('V5 exchange artifact size mismatch.');
    const imageBytes = new Uint8Array(await readFile(imagePath));
    const image = await acceptKnowledgeExchangeTransferWithEd25519(
      offer,
      imageBytes,
      identity.keyring,
      new KnowledgeSyncReplayCacheV1(),
      now,
      globalThis.crypto,
      snapshotConfig.identity.principal
    );
    return await commitAcceptedExchange(
      snapshotConfig,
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

function isErrorInstance(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  try {
    if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
  } catch {
    return true;
  }
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) {
    try {
      return structuredClone(value) instanceof Error;
    } catch {
      return false;
    }
  }
  return false;
}

function hasExoticBrand(value: object): boolean {
  if (
    Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag) ||
    Symbol.toStringTag in value
  ) {
    return true;
  }
  if (isErrorInstance(value)) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  if (REGEXP_SOURCE_GET) {
    try {
      REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (MAP_SIZE_GET) {
    try {
      MAP_SIZE_GET.call(value);
      return true;
    } catch {
      /* not Map */
    }
  }
  if (SET_SIZE_GET) {
    try {
      SET_SIZE_GET.call(value);
      return true;
    } catch {
      /* not Set */
    }
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_GET) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
    }
  }
  return false;
}

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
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

function snapshotIdentityConfig(
  config: Record<string, unknown>
): ExchangeConfig['identity'] {
  const rawIdentity = ownProp(config, 'identity');
  if (!isPlainRecord(rawIdentity)) {
    throw new Error('V5 exchange identity config is malformed.');
  }
  return {
    principal: ownProp(rawIdentity, 'principal'),
    keyId: ownProp(rawIdentity, 'keyId'),
    privateKeyPath: ownProp(rawIdentity, 'privateKeyPath'),
    keyringPath: ownProp(rawIdentity, 'keyringPath'),
  } as ExchangeConfig['identity'];
}

function snapshotDenseArray(value: unknown): unknown {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    return undefined;
  }
  if (!isArr) {
    return value;
  }
  const length = value.length;
  const out = new Array<unknown>(length);
  for (let index = 0; index < length; index += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, index)) {
      return null;
    }
    out[index] = value[index];
  }
  if (value.length !== length) {
    return null;
  }
  return out;
}

function snapshotExportConfig(
  config: Record<string, unknown>,
  to: string
): ExchangeConfig {
  const snapshotIdentity = snapshotIdentityConfig(config);
  const rawPeers = ownProp(config, 'peers');
  if (!isPlainRecord(rawPeers)) {
    throw new Error('V5 exchange peers config is malformed.');
  }
  if (!Object.prototype.hasOwnProperty.call(rawPeers, to)) {
    throw new Error(`V5 exchange peer was not configured: ${to}.`);
  }
  const rawPeer = rawPeers[to];
  if (!isPlainRecord(rawPeer)) {
    throw new Error(`V5 exchange peer ${to} is malformed.`);
  }
  const peerPrincipal = assertNonEmptyString(
    ownProp(rawPeer, 'principal'),
    `peer ${to} principal`
  );
  const snapshotPeers = Object.create(null) as ExchangeConfig['peers'];
  snapshotPeers[to] = {
    principal: peerPrincipal,
    keyId: '',
    url: '',
  };
  return {
    identity: snapshotIdentity,
    peers: snapshotPeers,
  } as ExchangeConfig;
}

function snapshotImportConfig(config: Record<string, unknown>): ExchangeConfig {
  const snapshotIdentity = snapshotIdentityConfig(config);
  const rawPolicy = ownProp(config, 'policy');
  if (!isPlainRecord(rawPolicy)) {
    throw new Error('V5 exchange policy config is malformed.');
  }
  const rawReceive = ownProp(rawPolicy, 'receive');
  if (!isPlainRecord(rawReceive)) {
    throw new Error('V5 exchange receive policy is malformed.');
  }
  const snapshotReceive = {
    senders: snapshotDenseArray(ownProp(rawReceive, 'senders')),
    kinds: snapshotDenseArray(ownProp(rawReceive, 'kinds')),
    maxBytes: ownProp(rawReceive, 'maxBytes'),
    namespaces: snapshotDenseArray(ownProp(rawReceive, 'namespaces')),
  } as ExchangeConfig['policy']['receive'];
  return {
    identity: snapshotIdentity,
    policy: {
      receive: snapshotReceive,
      adopt: 'deny',
    },
  } as ExchangeConfig;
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
