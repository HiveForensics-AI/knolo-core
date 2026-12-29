import {
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
  type Digest,
  type KnowledgeImageV5,
  type KnowledgeObjectInput,
} from './knowledge_image_v5.js';
import {
  compareKnowledgeSyncImagesV5,
  fastForwardKnowledgeImageV5,
  type KnowledgeSyncPlanV1,
} from './knowledge_sync_v5.js';
import {
  applyKnowledgeSyncMergeV5,
  type KnowledgeMergeApplyOptionsV1,
  type KnowledgeMergeResultV1,
} from './knowledge_merge_v5.js';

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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ArrayBuffer.isView(value)
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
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

function copyBinaryBytes(value: unknown): Uint8Array | null {
  const u8 = copyNonDetachedUint8Array(value);
  if (u8 !== null) return u8;
  if (isRealArrayBuffer(value)) {
    if (isDetachedArrayBuffer(value)) return null;
    const view = new Uint8Array(value);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
  }
  if (isRealSharedArrayBuffer(value)) {
    const view = new Uint8Array(value);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
  }
  return null;
}

export type KnowledgeTransactionOptionsV5 = {
  actor?: string;
};

/** A read-only point-in-time view of the committed V5 image. */
export type KnowledgeSnapshotV5 = Readonly<KnowledgeImageV5>;

/**
 * Single-writer, append-only V5 store.
 *
 * Readers receive detached image instances. A transaction reserves the one
 * writer slot until commit or rollback, while its base commit digest provides
 * an optimistic conflict check at commit time.
 */
export class KnowledgeImageStoreV5 {
  private current: KnowledgeImageV5;
  private active?: KnowledgeTransactionV5;

  constructor(initial: KnowledgeImageV5 | ArrayBufferLike | Uint8Array) {
    this.current = cloneImage(initial);
  }

  snapshot(): KnowledgeSnapshotV5 {
    return cloneImage(this.current);
  }

  get stateRoot(): Digest {
    return this.current.stateRoot;
  }

  syncPlan(
    remote: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
    localKeyringRoot?: Digest,
    remoteKeyringRoot?: Digest
  ): KnowledgeSyncPlanV1 {
    return compareKnowledgeSyncImagesV5(
      this.current,
      remote,
      localKeyringRoot,
      remoteKeyringRoot
    );
  }

  fastForward(
    remote: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
    localKeyringRoot?: Digest,
    remoteKeyringRoot?: Digest,
    persist?: (image: KnowledgeSnapshotV5) => void
  ): KnowledgeSnapshotV5 {
    if (this.active)
      throw new Error(
        'Cannot fast-forward a V5 store with an active writer transaction.'
      );
    const next = fastForwardKnowledgeImageV5(
      this.current,
      remote,
      localKeyringRoot,
      remoteKeyringRoot
    ).image;
    persist?.(next);
    this.current = next;
    return this.snapshot();
  }

  merge(
    remote: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
    ancestor: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
    options: KnowledgeMergeApplyOptionsV1,
    localKeyringRoot?: Digest,
    remoteKeyringRoot?: Digest,
    ancestorKeyringRoot?: Digest,
    persist?: (image: KnowledgeSnapshotV5) => void
  ): KnowledgeSnapshotV5 {
    if (this.active)
      throw new Error(
        'Cannot merge a V5 store with an active writer transaction.'
      );
    const result: KnowledgeMergeResultV1 = applyKnowledgeSyncMergeV5(
      this.current,
      remote,
      ancestor,
      options,
      localKeyringRoot,
      remoteKeyringRoot,
      ancestorKeyringRoot
    );
    persist?.(result.image);
    this.current = result.image;
    return this.snapshot();
  }

  beginTransaction(
    options: KnowledgeTransactionOptionsV5 = {}
  ): KnowledgeTransactionV5 {
    if (this.active)
      throw new Error('A V5 writer transaction is already active.');
    const tx = new KnowledgeTransactionV5(
      this,
      this.current,
      options.actor ?? 'knolo-transaction'
    );
    this.active = tx;
    return tx;
  }

  commit(
    transaction: KnowledgeTransactionV5,
    persist?: (image: KnowledgeSnapshotV5) => void
  ): KnowledgeSnapshotV5 {
    if (this.active !== transaction || transaction.closed)
      throw new Error('Transaction is not active on this store.');
    if (this.current.commitDigest !== transaction.baseCommitDigest) {
      this.active = undefined;
      transaction.closed = true;
      throw new Error(
        'V5 transaction conflict: base commit is no longer current.'
      );
    }
    const next = createKnowledgeImageV5({
      baseImage: this.current,
      views: transaction.objects.length === 0 ? this.current.commit.views : undefined,
      objects: transaction.objects,
      actor: transaction.actor,
    });
    persist?.(next);
    this.current = next;
    this.active = undefined;
    transaction.closed = true;
    return this.snapshot();
  }

  rollback(transaction: KnowledgeTransactionV5): void {
    if (this.active !== transaction || transaction.closed)
      throw new Error('Transaction is not active on this store.');
    this.active = undefined;
    transaction.closed = true;
  }
}

export class KnowledgeTransactionV5 {
  readonly baseCommitDigest: Digest;
  readonly actor: string;
  readonly objects: KnowledgeObjectInput[] = [];
  closed = false;
  private readonly store: KnowledgeImageStoreV5;

  constructor(
    store: KnowledgeImageStoreV5,
    base: KnowledgeImageV5,
    actor: string
  ) {
    this.store = store;
    this.baseCommitDigest = base.commitDigest;
    this.actor = actor;
  }

  addObject(object: KnowledgeObjectInput): this {
    this.assertOpen();
    if (!isPlainObject(object)) {
      throw new Error('Malformed V5 transaction object.');
    }
    const rawBytes = ownField(object, 'bytes');
    const copiedBytes = copyNonDetachedUint8Array(rawBytes);
    if (!copiedBytes) {
      throw new Error('V5 transaction object bytes must be a Uint8Array.');
    }
    const rawMeta = ownField(object, 'meta');
    if (rawMeta !== undefined && !isPlainObject(rawMeta)) {
      throw new Error('V5 transaction object meta must be a plain object.');
    }
    const metaCopy: Record<string, unknown> = {};
    if (rawMeta) {
      for (const [key, val] of Object.entries(rawMeta)) {
        Object.defineProperty(metaCopy, key, {
          value: val,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    }
    const kind = ownField(object, 'kind') as KnowledgeObjectInput['kind'];
    this.objects.push({
      kind,
      bytes: copiedBytes,
      meta: metaCopy,
    });
    return this;
  }

  addObjects(objects: KnowledgeObjectInput[]): this {
    for (const object of objects) this.addObject(object);
    return this;
  }

  commit(): KnowledgeSnapshotV5 {
    this.assertOpen();
    return this.store.commit(this);
  }

  commitWith(
    persist: (image: KnowledgeSnapshotV5) => void
  ): KnowledgeSnapshotV5 {
    this.assertOpen();
    return this.store.commit(this, persist);
  }

  rollback(): void {
    this.assertOpen();
    this.store.rollback(this);
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('V5 transaction is closed.');
  }
}

function cloneImage(
  image: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  const directBytes = copyBinaryBytes(image);
  if (directBytes !== null) {
    return mountKnowledgeImageV5(directBytes);
  }
  if (
    image &&
    typeof image === 'object' &&
    !Array.isArray(image) &&
    Object.prototype.hasOwnProperty.call(image, 'bytes')
  ) {
    const innerBytes = copyBinaryBytes(
      (image as Record<string, unknown>).bytes
    );
    if (innerBytes !== null) {
      return mountKnowledgeImageV5(innerBytes);
    }
  }
  throw new Error('Malformed V5 store image input.');
}
