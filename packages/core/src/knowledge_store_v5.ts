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

const META_PLAIN_ERROR = 'V5 transaction object meta must be a plain object.';

// The plain-object error, keeping the value a Proxy trap or getter threw as its
// cause. The cause gets the descriptor ES2022 gives it (writable and
// configurable, not enumerable). It is defined with Object.defineProperty
// because the ES2021 lib has no Error options.
function metaPlainError(cause?: unknown): Error {
  const error = new Error(META_PLAIN_ERROR);
  if (arguments.length > 0) Object.defineProperty(error, 'cause', { value: cause, writable: true, enumerable: false, configurable: true });
  return error;
}

// A bounded prototype-based check, not an internal brand check. For ordinary
// objects whose prototypes and properties stay stable while they are inspected,
// it accepts a non-array object when { ...meta } loses no enumerable key that
// meta has, inherited ones included:
// - its prototype is null or this realm's Object.prototype; or
// - its prototype's own prototype is null (a null-prototype prototype, or
//   Object.prototype of another realm) and that prototype has no enumerable own
//   key, string or symbol.
// Only prototype links, own keys and their descriptors are read, never
// constructor or Symbol.toStringTag properties, though Proxy traps may run.
// It is not a security boundary against Proxies: a trap may hide, add or change
// keys or prototypes between this check and the copy, so for a Proxy meta the
// copy reflects what the traps return, as the spread on main did.
// It does not look at internal slots: an exotic object whose prototype was
// changed to an accepted one (a Date whose prototype is Object.prototype, for
// one) passes, and so does a Proxy reporting an accepted prototype. Their
// internal data is not copied, as on main. It assumes Object.prototype has no
// enumerable key of its own.
function isPlainMeta(meta: unknown): meta is Record<string, unknown> {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return false;
  const proto = Object.getPrototypeOf(meta);
  if (proto === null || proto === Object.prototype) return true;
  if (Object.getPrototypeOf(proto) !== null) return false;
  for (const key of Reflect.ownKeys(proto)) {
    if (Object.getOwnPropertyDescriptor(proto, key)?.enumerable) return false;
  }
  return true;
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
  // Copy this entry's bytes before its meta is checked or spread, so no Proxy
  // trap or getter that runs on this entry's meta can change or detach this
  // entry's source buffer before it is copied. This is per entry: in a batch,
  // a getter or trap in one entry's meta can still change a later entry's
  // source buffer before that later entry is copied, as on main. A detached
  // Uint8Array fails here, before the meta is looked at.
  const bytesCopy = new Uint8Array(bytes);
  // A Proxy trap that throws while the meta is checked is reported as the
  // plain-object error, with the thrown value as its cause.
  let plain: boolean;
  try {
    plain = isPlainMeta(meta);
  } catch (cause) {
    throw metaPlainError(cause);
  }
  if (!plain) throw metaPlainError();
  // A Proxy trap or an enumerable getter that throws during the spread is
  // reported the same way, also with the thrown value as its cause.
  let metaCopy: Record<string, unknown>;
  try {
    metaCopy = { ...meta };
  } catch (cause) {
    throw metaPlainError(cause);
  }
  return { ...rest, bytes: bytesCopy, meta: metaCopy };
}
