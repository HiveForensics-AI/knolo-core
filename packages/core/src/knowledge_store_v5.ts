import {
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
  type Digest,
  type KnowledgeImageV5,
  type KnowledgeObjectInput,
} from './knowledge_image_v5.js';
import { compareKnowledgeSyncImagesV5, fastForwardKnowledgeImageV5, type KnowledgeSyncPlanV1 } from './knowledge_sync_v5.js';
import { applyKnowledgeSyncMergeV5, type KnowledgeMergeApplyOptionsV1, type KnowledgeMergeResultV1 } from './knowledge_merge_v5.js';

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

  syncPlan(remote: KnowledgeImageV5 | ArrayBufferLike | Uint8Array, localKeyringRoot?: Digest, remoteKeyringRoot?: Digest): KnowledgeSyncPlanV1 {
    return compareKnowledgeSyncImagesV5(this.current, remote, localKeyringRoot, remoteKeyringRoot);
  }

  fastForward(remote: KnowledgeImageV5 | ArrayBufferLike | Uint8Array, localKeyringRoot?: Digest, remoteKeyringRoot?: Digest, persist?: (image: KnowledgeSnapshotV5) => void): KnowledgeSnapshotV5 {
    if (this.active) throw new Error('Cannot fast-forward a V5 store with an active writer transaction.');
    const next = fastForwardKnowledgeImageV5(this.current, remote, localKeyringRoot, remoteKeyringRoot).image;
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
    persist?: (image: KnowledgeSnapshotV5) => void,
  ): KnowledgeSnapshotV5 {
    if (this.active) throw new Error('Cannot merge a V5 store with an active writer transaction.');
    const result: KnowledgeMergeResultV1 = applyKnowledgeSyncMergeV5(this.current, remote, ancestor, options, localKeyringRoot, remoteKeyringRoot, ancestorKeyringRoot);
    persist?.(result.image);
    this.current = result.image;
    return this.snapshot();
  }

  beginTransaction(options: KnowledgeTransactionOptionsV5 = {}): KnowledgeTransactionV5 {
    if (this.active) throw new Error('A V5 writer transaction is already active.');
    const tx = new KnowledgeTransactionV5(this, this.current, options.actor ?? 'knolo-transaction');
    this.active = tx;
    return tx;
  }

  commit(transaction: KnowledgeTransactionV5, persist?: (image: KnowledgeSnapshotV5) => void): KnowledgeSnapshotV5 {
    if (this.active !== transaction || transaction.closed) throw new Error('Transaction is not active on this store.');
    if (this.current.commitDigest !== transaction.baseCommitDigest) {
      this.active = undefined;
      transaction.closed = true;
      throw new Error('V5 transaction conflict: base commit is no longer current.');
    }
    const next = createKnowledgeImageV5({
      baseImage: this.current,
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
    if (this.active !== transaction || transaction.closed) throw new Error('Transaction is not active on this store.');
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

  constructor(store: KnowledgeImageStoreV5, base: KnowledgeImageV5, actor: string) {
    this.store = store;
    this.baseCommitDigest = base.commitDigest;
    this.actor = actor;
  }

  addObject(object: KnowledgeObjectInput): this {
    this.assertOpen();
    this.objects.push(copyTransactionObject(object));
    return this;
  }

  addObjects(objects: KnowledgeObjectInput[]): this {
    this.assertOpen();
    // Check and copy every entry before queuing any, so a bad entry leaves the
    // transaction as it was.
    const copies: KnowledgeObjectInput[] = [];
    for (const object of objects) copies.push(copyTransactionObject(object));
    // A loop, not push(...copies): spreading a large batch passes one argument
    // per entry and can exceed the argument limit.
    for (const copy of copies) this.objects.push(copy);
    return this;
  }

  commit(): KnowledgeSnapshotV5 {
    this.assertOpen();
    return this.store.commit(this);
  }

  commitWith(persist: (image: KnowledgeSnapshotV5) => void): KnowledgeSnapshotV5 {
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

function cloneImage(image: KnowledgeImageV5 | ArrayBufferLike | Uint8Array): KnowledgeImageV5 {
  return image instanceof Uint8Array || image instanceof ArrayBuffer || typeof image === 'object' && image !== null && 'bytes' in image
    ? mountKnowledgeImageV5(image instanceof Uint8Array || image instanceof ArrayBuffer ? image : (image as KnowledgeImageV5).bytes)
    : mountKnowledgeImageV5(image as ArrayBufferLike);
}

const typedArrayName = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), Symbol.toStringTag)?.get;

// Reads the typed array's internal name, so a Uint8Array (or Buffer) from
// another realm is accepted and a Uint16Array, Uint8ClampedArray, DataView or
// look-alike object is not.
function isUint8Array(value: unknown): value is Uint8Array {
  return ArrayBuffer.isView(value) && typedArrayName?.call(value) === 'Uint8Array';
}

// True when the prototype chain above value holds an enumerable key that value
// does not own as enumerable, which { ...value } would silently drop.
function inheritsEnumerableKey(value: object, proto: object): boolean {
  for (let level: object | null = proto; level !== null; level = Object.getPrototypeOf(level)) {
    for (const key of Reflect.ownKeys(level)) {
      if (!Object.getOwnPropertyDescriptor(level, key)?.enumerable) continue;
      if (!Object.getOwnPropertyDescriptor(value, key)?.enumerable) return true;
    }
  }
  return false;
}

// Accepts a meta whose spread copy keeps every enumerable key: an object
// literal or Object.create(null), also from another realm, and any other object
// that inherits no enumerable key it does not own. A Date, Map, Set, boxed
// primitive, typed array or class instance has a prototype whose own prototype
// is not null; Object.create(custom) is accepted only when the custom prototype
// and the levels above it add no enumerable key. Only prototype links and
// property descriptors are read, so no getter or Symbol.toStringTag runs.
// A prototype link or descriptor trap that throws rejects the meta.
function isPlainMeta(value: unknown): value is Record<string, unknown> {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto === null || proto === Object.prototype) return true;
    if (inheritsEnumerableKey(value, proto)) return false;
    // Object.prototype of another realm sits directly above null, like null prototypes.
    return Object.getPrototypeOf(proto) === null;
  } catch {
    return false;
  }
}

// new Uint8Array(...) would turn a string into empty bytes, a number into that
// many zero bytes and a Uint16Array into truncated values, and the spread would
// turn a string, array or Date meta into index keys or {}. bytes and meta are
// read once, so the values copied are the ones checked.
function copyTransactionObject(object: unknown): KnowledgeObjectInput {
  if (!object || typeof object !== 'object' || Array.isArray(object)) {
    throw new Error('V5 transaction object must be an object.');
  }
  const { bytes, meta, ...rest } = object as KnowledgeObjectInput;
  if (!isUint8Array(bytes)) throw new Error('V5 transaction object bytes must be a Uint8Array.');
  if (!isPlainMeta(meta)) throw new Error('V5 transaction object meta must be a plain object.');
  return { ...rest, bytes: new Uint8Array(bytes), meta: { ...meta } };
}
