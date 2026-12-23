import {
  exchangeKnowledgeSyncImageOverTransportV5,
  type KnowledgeSyncExchangeAsyncVerificationOptionsV1,
  type KnowledgeSyncImageTransportExchangeResultV1,
} from './knowledge_sync_exchange_v5.js';
import type { Digest } from './knowledge_image_v5.js';
import type { KnowledgeSyncRequestV1 } from './knowledge_sync_protocol_v5.js';

export type KnowledgeSyncPeerV1 = {
  peerId: string;
};

export type KnowledgeSyncPeerDiscoveryInputV1 = {
  requestId: Digest;
  sender: string;
  summaryRoot: Digest;
};

export type KnowledgeSyncPeerDiscoveryV1 = {
  discover(
    input: KnowledgeSyncPeerDiscoveryInputV1
  ): KnowledgeSyncPeerV1[] | Promise<KnowledgeSyncPeerV1[]>;
};

export type KnowledgeSyncTransferCheckpointV1 = {
  requestId: Digest;
  offset: number;
  totalBytes?: number;
};

export type KnowledgeSyncTransferCheckpointKeyV1 = {
  requestId: Digest;
  peerId: string;
};

export type KnowledgeSyncTransferCheckpointStoreV1 = {
  load(
    key: KnowledgeSyncTransferCheckpointKeyV1
  ):
    | KnowledgeSyncTransferCheckpointV1
    | undefined
    | Promise<KnowledgeSyncTransferCheckpointV1 | undefined>;
  save(
    key: KnowledgeSyncTransferCheckpointKeyV1,
    checkpoint: KnowledgeSyncTransferCheckpointV1
  ): void | Promise<void>;
};

export type KnowledgeSyncHostImageTransferV1 = {
  responseBytes: ArrayBufferLike | Uint8Array;
  imageBytes: ArrayBufferLike | Uint8Array;
};

export type KnowledgeSyncHostImageTransportV1 = {
  requestImage(
    peer: KnowledgeSyncPeerV1,
    requestBytes: Uint8Array,
    checkpoint?: KnowledgeSyncTransferCheckpointV1
  ):
    | KnowledgeSyncHostImageTransferV1
    | Promise<KnowledgeSyncHostImageTransferV1>;
};

export type KnowledgeSyncHostMonitorEventV1 =
  | {
      kind: 'deployment.started';
      requestId: Digest;
      maxAttempts: number;
    }
  | {
      kind: 'peer.discovery';
      requestId: Digest;
      peerCount: number;
      peerId: string;
    }
  | {
      kind: 'peer.discovery.failed';
      requestId: Digest;
      error: string;
    }
  | {
      kind: 'transfer.attempt';
      requestId: Digest;
      peerId: string;
      attempt: number;
      resumeOffset: number;
    }
  | {
      kind: 'transfer.retry';
      requestId: Digest;
      peerId: string;
      attempt: number;
      resumeOffset: number;
      error: string;
    }
  | {
      kind: 'deployment.succeeded';
      requestId: Digest;
      peerId: string;
      attempts: number;
      bytes: number;
    }
  | {
      kind: 'deployment.expired';
      requestId: Digest;
      peerId: string;
      attempt: number;
    }
  | {
      kind: 'deployment.replayed';
      requestId: Digest;
      peerId: string;
      attempt: number;
    }
  | {
      kind: 'deployment.failed';
      requestId: Digest;
      peerId: string;
      attempts: number;
      error: string;
    };

export type KnowledgeSyncHostMonitorV1 = (
  event: KnowledgeSyncHostMonitorEventV1
) => void | Promise<void>;

export type KnowledgeSyncHostDeploymentOptionsV1 = {
  request: KnowledgeSyncRequestV1;
  discovery: KnowledgeSyncPeerDiscoveryV1;
  transport: KnowledgeSyncHostImageTransportV1;
  verification: Omit<KnowledgeSyncExchangeAsyncVerificationOptionsV1, 'now'>;
  now: number | (() => number);
  peerId?: string;
  maxAttempts?: number;
  checkpointStore?: KnowledgeSyncTransferCheckpointStoreV1;
  monitor?: KnowledgeSyncHostMonitorV1;
};

export type KnowledgeSyncHostDeploymentResultV1 =
  KnowledgeSyncImageTransportExchangeResultV1 & {
    peer: KnowledgeSyncPeerV1;
    attempts: number;
    checkpoint: KnowledgeSyncTransferCheckpointV1;
  };

/** A bounded transfer error that lets a host preserve its last good checkpoint. */
export class KnowledgeSyncTransferErrorV1 extends Error {
  readonly checkpoint?: KnowledgeSyncTransferCheckpointV1;

  constructor(message: string, checkpoint?: KnowledgeSyncTransferCheckpointV1) {
    super(message);
    this.name = 'KnowledgeSyncTransferErrorV1';
    this.checkpoint = checkpoint;
  }
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function readOwnField(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * Discover one explicitly selected peer and carry one verified V5 image
 * exchange through a host-owned, retryable transport.
 *
 * This coordinator does not open sockets, resolve credentials, choose an
 * endpoint, or persist deployment state. Those concerns stay in the supplied
 * discovery, transport, and monitoring adapters.
 */
export async function executeKnowledgeSyncHostDeploymentV5(
  options: KnowledgeSyncHostDeploymentOptionsV1
): Promise<KnowledgeSyncHostDeploymentResultV1> {
  if (!isPlainRecord(options)) {
    throw new Error('V5 host deployment options must be a plain object.');
  }
  const rawMaxAttempts = readOwnField(options, 'maxAttempts');
  const maxAttempts = rawMaxAttempts === undefined ? 3 : rawMaxAttempts;
  if (
    typeof maxAttempts !== 'number' ||
    !Number.isSafeInteger(maxAttempts) ||
    Object.is(maxAttempts, -0) ||
    maxAttempts < 1
  ) {
    throw new Error(
      'V5 host deployment attempt limit must be a positive safe integer.'
    );
  }
  const request = readOwnField(options, 'request') as KnowledgeSyncRequestV1;
  if (!isPlainRecord(request)) {
    throw new Error('V5 host deployment request must be a plain object.');
  }
  const requestId = readOwnField(request, 'requestId');
  const sender = readOwnField(request, 'sender');
  const summary = readOwnField(request, 'summary');
  if (
    typeof requestId !== 'string' ||
    requestId.length === 0 ||
    typeof sender !== 'string' ||
    sender.length === 0 ||
    !isPlainRecord(summary)
  ) {
    throw new Error('V5 host deployment request is malformed.');
  }
  const summaryRoot = readOwnField(summary, 'summaryRoot');
  if (typeof summaryRoot !== 'string' || summaryRoot.length === 0) {
    throw new Error('V5 host deployment request summaryRoot is malformed.');
  }
  const discovery = readOwnField(
    options,
    'discovery'
  ) as KnowledgeSyncPeerDiscoveryV1;
  if (
    !discovery ||
    typeof discovery !== 'object' ||
    typeof discovery.discover !== 'function'
  ) {
    throw new Error('V5 host deployment discovery adapter is invalid.');
  }
  const transport = readOwnField(
    options,
    'transport'
  ) as KnowledgeSyncHostImageTransportV1;
  if (
    !transport ||
    typeof transport !== 'object' ||
    typeof transport.requestImage !== 'function'
  ) {
    throw new Error('V5 host deployment transport adapter is invalid.');
  }
  const verification = readOwnField(options, 'verification') as Omit<
    KnowledgeSyncExchangeAsyncVerificationOptionsV1,
    'now'
  >;
  if (!isPlainRecord(verification)) {
    throw new Error(
      'V5 host deployment verification options must be a plain object.'
    );
  }
  const nowSource = readOwnField(options, 'now') as number | (() => number);
  if (
    typeof nowSource !== 'function' &&
    (typeof nowSource !== 'number' ||
      !Number.isSafeInteger(nowSource) ||
      Object.is(nowSource, -0))
  ) {
    throw new Error(
      'V5 host deployment clock must be a safe integer or function.'
    );
  }
  const rawPeerId = readOwnField(options, 'peerId');
  if (
    rawPeerId !== undefined &&
    (typeof rawPeerId !== 'string' || rawPeerId.trim().length === 0)
  ) {
    throw new Error('V5 host deployment peerId must be a non-empty string.');
  }
  const explicitPeerId = rawPeerId as string | undefined;
  const rawCheckpointStore = readOwnField(options, 'checkpointStore');
  if (
    rawCheckpointStore !== undefined &&
    (!rawCheckpointStore ||
      typeof rawCheckpointStore !== 'object' ||
      typeof (rawCheckpointStore as KnowledgeSyncTransferCheckpointStoreV1)
        .load !== 'function' ||
      typeof (rawCheckpointStore as KnowledgeSyncTransferCheckpointStoreV1)
        .save !== 'function')
  ) {
    throw new Error('V5 host deployment checkpointStore adapter is invalid.');
  }
  const checkpointStore = rawCheckpointStore as
    KnowledgeSyncTransferCheckpointStoreV1 | undefined;
  const rawMonitor = readOwnField(options, 'monitor');
  if (rawMonitor !== undefined && typeof rawMonitor !== 'function') {
    throw new Error('V5 host deployment monitor must be a function.');
  }
  const monitor = rawMonitor as KnowledgeSyncHostMonitorV1 | undefined;

  await monitor?.({
    kind: 'deployment.started',
    requestId,
    maxAttempts,
  });

  let peers: KnowledgeSyncPeerV1[];
  let peer: KnowledgeSyncPeerV1;
  try {
    peers = await discovery.discover({
      requestId,
      sender,
      summaryRoot,
    });
    peer = selectPeer(peers, explicitPeerId);
  } catch (error) {
    await monitor?.({
      kind: 'peer.discovery.failed',
      requestId,
      error: errorMessage(error),
    });
    throw error;
  }
  await monitor?.({
    kind: 'peer.discovery',
    requestId,
    peerCount: peers.length,
    peerId: peer.peerId,
  });

  let checkpoint = await checkpointStore?.load({
    requestId,
    peerId: peer.peerId,
  });
  if (checkpoint !== undefined) {
    checkpoint = validateCheckpoint(checkpoint, requestId);
  }
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await monitor?.({
      kind: 'transfer.attempt',
      requestId,
      peerId: peer.peerId,
      attempt,
      resumeOffset: checkpoint?.offset ?? 0,
    });

    let exchanged: KnowledgeSyncImageTransportExchangeResultV1;
    try {
      exchanged = await exchangeKnowledgeSyncImageOverTransportV5(request, {
        ...verification,
        now: typeof nowSource === 'function' ? nowSource() : nowSource,
        transport: {
          requestImage: (requestBytes) =>
            transport.requestImage(peer, requestBytes, checkpoint),
        },
      });
    } catch (error) {
      lastError = error;
      if (isExpiredError(error)) {
        await monitor?.({
          kind: 'deployment.expired',
          requestId,
          peerId: peer.peerId,
          attempt,
        });
        throw error;
      }
      if (isReplayError(error)) {
        await monitor?.({
          kind: 'deployment.replayed',
          requestId,
          peerId: peer.peerId,
          attempt,
        });
        throw error;
      }
      if (error instanceof KnowledgeSyncTransferErrorV1 && error.checkpoint) {
        checkpoint = validateCheckpoint(error.checkpoint, requestId);
        await checkpointStore?.save(
          { requestId, peerId: peer.peerId },
          checkpoint
        );
      }
      if (attempt < maxAttempts) {
        await monitor?.({
          kind: 'transfer.retry',
          requestId,
          peerId: peer.peerId,
          attempt,
          resumeOffset: checkpoint?.offset ?? 0,
          error: errorMessage(error),
        });
        continue;
      }
      await monitor?.({
        kind: 'deployment.failed',
        requestId,
        peerId: peer.peerId,
        attempts: attempt,
        error: errorMessage(error),
      });
      throw error;
    }

    // The exchange admits the request to the replay cache before returning.
    // These callbacks therefore must not share the retry catch: a persistence
    // or monitoring failure must surface as-is without retransmitting the
    // already-admitted request.
    const nextCheckpoint = {
      requestId,
      offset: exchanged.imageBytes.length,
      totalBytes: exchanged.imageBytes.length,
    } satisfies KnowledgeSyncTransferCheckpointV1;
    await checkpointStore?.save(
      { requestId, peerId: peer.peerId },
      nextCheckpoint
    );
    await monitor?.({
      kind: 'deployment.succeeded',
      requestId,
      peerId: peer.peerId,
      attempts: attempt,
      bytes: exchanged.imageBytes.length,
    });
    return {
      ...exchanged,
      peer,
      attempts: attempt,
      checkpoint: nextCheckpoint,
    };
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('V5 host deployment failed without an error.');
}

function selectPeer(
  peers: KnowledgeSyncPeerV1[],
  peerId?: string
): KnowledgeSyncPeerV1 {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(peers);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new Error('V5 host peer discovery returned malformed peers.');
  }
  const len = peers.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    Object.keys(peers).length < len
  ) {
    throw new Error('V5 host peer discovery returned malformed peers.');
  }
  const uniqueMap = new Map<string, KnowledgeSyncPeerV1>();
  for (let i = 0; i < len; i += 1) {
    if (!REFLECT_APPLY(HAS_OWN, peers, [i])) {
      throw new Error('V5 host peer discovery returned malformed peers.');
    }
    const entry = peers[i];
    if (peers.length !== len) {
      throw new Error('V5 host peer discovery returned malformed peers.');
    }
    if (!isPlainRecord(entry)) {
      throw new Error('V5 host peer discovery returned malformed peers.');
    }
    const id = readOwnField(entry, 'peerId');
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new Error('V5 host peer discovery returned malformed peers.');
    }
    uniqueMap.set(id, { peerId: id });
  }
  const unique = [...uniqueMap.values()].sort((left, right) =>
    compareCodeUnits(left.peerId, right.peerId)
  );
  if (peerId !== undefined) {
    const selected = unique.find((peer) => peer.peerId === peerId);
    if (!selected)
      throw new Error(`V5 host peer was not discovered: ${peerId}.`);
    return selected;
  }
  if (unique.length !== 1) {
    throw new Error(
      'V5 host deployment requires an explicit peer when discovery is not singular.'
    );
  }
  return unique[0];
}

function validateCheckpoint(
  checkpoint: KnowledgeSyncTransferCheckpointV1,
  requestId: Digest
): KnowledgeSyncTransferCheckpointV1 {
  if (
    checkpoint.requestId !== requestId ||
    !Number.isSafeInteger(checkpoint.offset) ||
    checkpoint.offset < 0 ||
    (checkpoint.totalBytes !== undefined &&
      (!Number.isSafeInteger(checkpoint.totalBytes) ||
        checkpoint.totalBytes < checkpoint.offset))
  ) {
    throw new Error('Malformed V5 host transfer checkpoint.');
  }
  return { ...checkpoint };
}

function isExpiredError(error: unknown): boolean {
  return errorMessage(error).toLowerCase().includes('validity window');
}

function isReplayError(error: unknown): boolean {
  return errorMessage(error).toLowerCase().includes('replay');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
