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
    throw new Error('V5 host deployment options must be an object.');
  }
  const rawMaxAttempts = hasOwn(options, 'maxAttempts')
    ? options.maxAttempts
    : undefined;
  const maxAttempts = rawMaxAttempts === undefined ? 3 : rawMaxAttempts;
  if (
    typeof maxAttempts !== 'number' ||
    !Number.isSafeInteger(maxAttempts) ||
    maxAttempts < 1
  ) {
    throw new Error(
      'V5 host deployment attempt limit must be a positive safe integer.'
    );
  }
  const requestedPeerId = hasOwn(options, 'peerId')
    ? options.peerId
    : undefined;
  if (requestedPeerId !== undefined && !isNonEmptyString(requestedPeerId)) {
    throw new Error('V5 host deployment peerId must be a non-empty string.');
  }

  await options.monitor?.({
    kind: 'deployment.started',
    requestId: options.request.requestId,
    maxAttempts,
  });

  let peers: KnowledgeSyncPeerV1[];
  let peer: KnowledgeSyncPeerV1;
  try {
    peers = await options.discovery.discover({
      requestId: options.request.requestId,
      sender: options.request.sender,
      summaryRoot: options.request.summary.summaryRoot,
    });
    peer = selectPeer(peers, requestedPeerId);
  } catch (error) {
    await options.monitor?.({
      kind: 'peer.discovery.failed',
      requestId: options.request.requestId,
      error: errorMessage(error),
    });
    throw error;
  }
  await options.monitor?.({
    kind: 'peer.discovery',
    requestId: options.request.requestId,
    peerCount: peers.length,
    peerId: peer.peerId,
  });

  let checkpoint = await options.checkpointStore?.load({
    requestId: options.request.requestId,
    peerId: peer.peerId,
  });
  if (checkpoint !== undefined) {
    checkpoint = validateCheckpoint(checkpoint, options.request.requestId);
  }
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await options.monitor?.({
      kind: 'transfer.attempt',
      requestId: options.request.requestId,
      peerId: peer.peerId,
      attempt,
      resumeOffset: checkpoint?.offset ?? 0,
    });

    let exchanged: KnowledgeSyncImageTransportExchangeResultV1;
    try {
      exchanged = await exchangeKnowledgeSyncImageOverTransportV5(
        options.request,
        {
          ...options.verification,
          now: typeof options.now === 'function' ? options.now() : options.now,
          transport: {
            requestImage: (requestBytes) =>
              options.transport.requestImage(peer, requestBytes, checkpoint),
          },
        }
      );
    } catch (error) {
      lastError = error;
      if (isExpiredError(error)) {
        await options.monitor?.({
          kind: 'deployment.expired',
          requestId: options.request.requestId,
          peerId: peer.peerId,
          attempt,
        });
        throw error;
      }
      if (isReplayError(error)) {
        await options.monitor?.({
          kind: 'deployment.replayed',
          requestId: options.request.requestId,
          peerId: peer.peerId,
          attempt,
        });
        throw error;
      }
      if (
        error instanceof KnowledgeSyncTransferErrorV1 &&
        error.checkpoint !== undefined
      ) {
        checkpoint = validateCheckpoint(
          error.checkpoint,
          options.request.requestId
        );
        await options.checkpointStore?.save(
          { requestId: options.request.requestId, peerId: peer.peerId },
          checkpoint
        );
      }
      if (attempt < maxAttempts) {
        await options.monitor?.({
          kind: 'transfer.retry',
          requestId: options.request.requestId,
          peerId: peer.peerId,
          attempt,
          resumeOffset: checkpoint?.offset ?? 0,
          error: errorMessage(error),
        });
        continue;
      }
      await options.monitor?.({
        kind: 'deployment.failed',
        requestId: options.request.requestId,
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
      requestId: options.request.requestId,
      offset: exchanged.imageBytes.length,
      totalBytes: exchanged.imageBytes.length,
    } satisfies KnowledgeSyncTransferCheckpointV1;
    await options.checkpointStore?.save(
      { requestId: options.request.requestId, peerId: peer.peerId },
      nextCheckpoint
    );
    await options.monitor?.({
      kind: 'deployment.succeeded',
      requestId: options.request.requestId,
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
  if (!Array.isArray(peers)) {
    throw new Error('V5 host peer discovery returned malformed peers.');
  }
  const byId = new Map<string, KnowledgeSyncPeerV1>();
  for (let index = 0; index < peers.length; index++) {
    if (!hasOwn(peers, index)) {
      throw new Error('V5 host peer discovery returned malformed peers.');
    }
    const candidate: unknown = peers[index];
    if (!isPlainRecord(candidate) || !hasOwn(candidate, 'peerId')) {
      throw new Error('V5 host peer discovery returned malformed peers.');
    }
    const peerName = candidate.peerId;
    if (!isNonEmptyString(peerName)) {
      throw new Error('V5 host peer discovery returned malformed peers.');
    }
    byId.set(peerName, candidate as KnowledgeSyncPeerV1);
  }
  const unique = [...byId.values()].sort((left, right) =>
    compareCodeUnits(left.peerId, right.peerId)
  );
  if (peerId !== undefined) {
    if (!isNonEmptyString(peerId)) {
      throw new Error('V5 host deployment peerId must be a non-empty string.');
    }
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
  checkpoint: unknown,
  requestId: Digest
): KnowledgeSyncTransferCheckpointV1 {
  if (
    !isPlainRecord(checkpoint) ||
    !hasOwn(checkpoint, 'requestId') ||
    !hasOwn(checkpoint, 'offset')
  ) {
    throw new Error('Malformed V5 host transfer checkpoint.');
  }
  const checkpointRequestId = checkpoint.requestId;
  const offset = checkpoint.offset;
  if (checkpointRequestId !== requestId || !isNonNegativeSafeInteger(offset)) {
    throw new Error('Malformed V5 host transfer checkpoint.');
  }
  if ('totalBytes' in checkpoint && !hasOwn(checkpoint, 'totalBytes')) {
    throw new Error('Malformed V5 host transfer checkpoint.');
  }
  const totalBytes = hasOwn(checkpoint, 'totalBytes')
    ? checkpoint.totalBytes
    : undefined;
  if (
    totalBytes !== undefined &&
    (!isNonNegativeSafeInteger(totalBytes) || totalBytes < offset)
  ) {
    throw new Error('Malformed V5 host transfer checkpoint.');
  }
  return totalBytes === undefined
    ? { requestId: checkpointRequestId, offset }
    : { requestId: checkpointRequestId, offset, totalBytes };
}

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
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
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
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
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const BUILTIN_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  [BIGINT_VALUE_OF, []],
];

function hasBuiltinBrand(value: object): boolean {
  for (const [fn, args] of BUILTIN_BRAND_CALLS) {
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  for (const getter of [
    REGEXP_SOURCE,
    ARRAY_BUFFER_BYTE_LENGTH,
    SHARED_ARRAY_BUFFER_BYTE_LENGTH,
  ]) {
    if (!getter) continue;
    try {
      REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    // Reject own Symbol.toStringTag without invoking tag getters so built-ins
    // such as prototype-stripped Error cannot spoof '[object Object]' on
    // Node 20/22 where Error.isError is unavailable.
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (ERROR_IS_ERROR?.(value) || value instanceof Error) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(OBJ_HAS_OWN, value, [key]);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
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
