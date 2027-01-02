import {
  executeKnowledgeSyncHostDeploymentV5,
  type KnowledgeSyncHostDeploymentOptionsV1,
  type KnowledgeSyncHostDeploymentResultV1,
  type KnowledgeSyncHostImageTransferV1,
  type KnowledgeSyncHostImageTransportV1,
  type KnowledgeSyncPeerDiscoveryInputV1,
  type KnowledgeSyncPeerDiscoveryV1,
  type KnowledgeSyncPeerV1,
  type KnowledgeSyncTransferCheckpointV1,
} from './knowledge_sync_host_v5.js';
import { DurableKnowledgeImageStoreV5 } from './knowledge_store_v5.node.js';
import {
  executeKnowledgeAuthorizedOperationV5,
  type KnowledgeAuthorizedOperationBoundaryV1,
} from './knowledge_authorized_operations_v5.js';
import type { Digest } from './knowledge_image_v5.js';

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)?.get;

const OBJECT_PROTO = Object.prototype;
const DATE_GET_TIME = Date.prototype.getTime;
const REGEXP_EXEC = RegExp.prototype.exec;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;

function isPlainObjectRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== OBJECT_PROTO && proto !== null) return false;
  if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
  try {
    DATE_GET_TIME.call(value);
    return false;
  } catch {}
  try {
    REGEXP_EXEC.call(value, '');
    return false;
  } catch {}
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return false;
    } catch {}
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return false;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value);
      return false;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value);
      return false;
    } catch {}
  }
  try {
    WEAK_MAP_HAS.call(value, value);
    return false;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, value);
    return false;
  } catch {}
  try {
    PROMISE_THEN.call(value);
    return false;
  } catch {}
  return true;
}

function ownField(obj: object, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key)
    ? (obj as Record<string, unknown>)[key]
    : undefined;
}

function isRealArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !arrayBufferByteLengthGetter) {
    return false;
  }
  try {
    arrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isRealSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    !sharedArrayBufferByteLengthGetter
  ) {
    return false;
  }
  try {
    sharedArrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (arrayBufferDetachedGetter) {
    return Boolean(arrayBufferDetachedGetter.call(buffer));
  }
  try {
    arrayBufferSlice.call(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return null;
  }
  try {
    if (typedArrayTagGetter?.call(value) !== 'Uint8Array') return null;
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return null;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(value))
      : (value as Uint8Array).byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(value))
      : (value as Uint8Array).byteLength;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

export type InMemoryKnowledgeSyncPeerHandlerV5 = (
  requestBytes: Uint8Array,
  checkpoint?: KnowledgeSyncTransferCheckpointV1
) =>
  KnowledgeSyncHostImageTransferV1 | Promise<KnowledgeSyncHostImageTransferV1>;

/**
 * A deterministic reference adapter for host integration tests and local
 * development. It models discovery and byte transfer without sockets,
 * credentials, or deployment state.
 */
// String() throws for a null-prototype object; keep the intended error.
function describeValue(value: unknown): string {
  try {
    return String(value);
  } catch {
    return '[unprintable]';
  }
}

export class InMemoryKnowledgeSyncHostAdapterV5
  implements KnowledgeSyncPeerDiscoveryV1, KnowledgeSyncHostImageTransportV1
{
  private readonly handlers = new Map<
    string,
    InMemoryKnowledgeSyncPeerHandlerV5
  >();

  constructor(
    peers: Array<{
      peerId: string;
      handler: InMemoryKnowledgeSyncPeerHandlerV5;
    }> = []
  ) {
    for (const peer of peers) this.addPeer(peer.peerId, peer.handler);
  }

  addPeer(peerId: string, handler: InMemoryKnowledgeSyncPeerHandlerV5): this {
    if (
      typeof peerId !== 'string' ||
      peerId.trim().length === 0 ||
      this.handlers.has(peerId)
    ) {
      throw new Error(
        `V5 in-memory sync peer ID is invalid or already registered: ${describeValue(peerId)}.`
      );
    }
    if (typeof handler !== 'function') {
      throw new Error(
        `V5 in-memory sync peer handler must be a function for peer: ${peerId}.`
      );
    }
    this.handlers.set(peerId, handler);
    return this;
  }

  discover(_input: KnowledgeSyncPeerDiscoveryInputV1): KnowledgeSyncPeerV1[] {
    return [...this.handlers.keys()].sort().map((peerId) => ({ peerId }));
  }

  async requestImage(
    peer: KnowledgeSyncPeerV1,
    requestBytes: Uint8Array,
    checkpoint?: KnowledgeSyncTransferCheckpointV1
  ): Promise<KnowledgeSyncHostImageTransferV1> {
    const peerId = isPlainObjectRecord(peer)
      ? ownField(peer, 'peerId')
      : undefined;
    if (typeof peerId !== 'string' || peerId.trim().length === 0) {
      throw new Error('V5 in-memory sync peer is invalid.');
    }
    const copiedRequestBytes = copyNonDetachedUint8Array(requestBytes);
    if (!copiedRequestBytes) {
      throw new Error('V5 in-memory sync requestBytes must be a Uint8Array.');
    }
    const handler = this.handlers.get(peerId);
    if (!handler)
      throw new Error(`V5 in-memory sync peer is unavailable: ${peerId}.`);
    const snapshotCheckpoint =
      checkpoint === undefined ? undefined : { ...checkpoint };
    return handler(copiedRequestBytes, snapshotCheckpoint);
  }
}

export type KnowledgeSyncHostFastForwardOptionsV1 = {
  deployment: KnowledgeSyncHostDeploymentOptionsV1;
  store: DurableKnowledgeImageStoreV5;
  actor: string;
  authorization: KnowledgeAuthorizedOperationBoundaryV1;
  localKeyringRoot?: Digest;
  remoteKeyringRoot?: Digest;
};

export type KnowledgeSyncHostApplyResultV1 = {
  deployment: KnowledgeSyncHostDeploymentResultV1;
  beforeStateRoot: Digest;
  afterStateRoot: Digest;
  planRoot: Digest;
};

/**
 * Run the host deployment coordinator, then apply only a verified direct
 * remote-ahead image through the same explicit authorization boundary used by
 * other V5 mutations.
 */
export async function executeKnowledgeSyncHostFastForwardV5(
  options: KnowledgeSyncHostFastForwardOptionsV1
): Promise<KnowledgeSyncHostApplyResultV1> {
  if (!isPlainObjectRecord(options)) {
    throw new Error('V5 sync host fast-forward options must be an object.');
  }
  const deploymentOptions = ownField(
    options,
    'deployment'
  ) as KnowledgeSyncHostDeploymentOptionsV1;
  const store = ownField(options, 'store') as DurableKnowledgeImageStoreV5;
  const actor = ownField(options, 'actor') as string;
  const authorization = ownField(
    options,
    'authorization'
  ) as KnowledgeAuthorizedOperationBoundaryV1;
  const localKeyringRoot = ownField(options, 'localKeyringRoot') as
    Digest | undefined;
  const remoteKeyringRoot = ownField(options, 'remoteKeyringRoot') as
    Digest | undefined;
  if (
    (localKeyringRoot !== undefined || remoteKeyringRoot !== undefined) &&
    localKeyringRoot !== remoteKeyringRoot
  ) {
    throw new Error('V5 fast-forward keyring roots do not match.');
  }
  // Verify the store is open before invoking transport and admitting replay state.
  void store.stateRoot;
  const deployment =
    await executeKnowledgeSyncHostDeploymentV5(deploymentOptions);
  const beforeStateRoot = store.stateRoot;
  const plan = store.syncPlan(
    deployment.image,
    localKeyringRoot,
    remoteKeyringRoot
  );
  const applied = executeKnowledgeAuthorizedOperationV5(
    authorization,
    {
      operation: 'sync',
      actor,
      stateRoot: beforeStateRoot,
      planRoot: plan.planRoot,
      details: {
        peerId: deployment.peer.peerId,
        requestId: deploymentOptions.request.requestId,
      },
    },
    () =>
      store.fastForward(deployment.image, localKeyringRoot, remoteKeyringRoot)
  );
  return {
    deployment,
    beforeStateRoot,
    afterStateRoot: applied.stateRoot,
    planRoot: plan.planRoot,
  };
}
