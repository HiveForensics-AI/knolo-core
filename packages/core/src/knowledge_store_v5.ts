import {
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
  type CborValue,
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

export type KnowledgeTransactionOptionsV5 = {
  actor?: string;
};

/** A read-only point-in-time view of the committed V5 image. */
export type KnowledgeSnapshotV5 = Readonly<KnowledgeImageV5>;

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (
  Error as ErrorConstructor & { isError?: (v: unknown) => boolean }
).isError;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;

const MAX_META_DEPTH = 64;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function hasOwn(obj: object, key: PropertyKey): boolean {
  return HAS_OWN.call(obj, key);
}

function defineOwnDataProperty(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function hasBuiltinBrand(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(TYPED_ARRAY_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value)
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  let proto: object | null;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value))
    return false;
  if (value instanceof Error) return false;
  try {
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  if (hasBuiltinBrand(value)) return false;
  return true;
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      if (Reflect.apply(ARRAY_BUFFER_DETACHED, buffer, []) === true)
        return true;
    } catch {
      // Not an ArrayBuffer (e.g. SharedArrayBuffer)
    }
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function isIntrinsicUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object' || !TYPED_ARRAY_TAG) return false;
  try {
    return Reflect.apply(TYPED_ARRAY_TAG, value, []) === 'Uint8Array';
  } catch {
    return false;
  }
}

function copyIntrinsicUint8Array(value: unknown, label: string): Uint8Array {
  if (!isIntrinsicUint8Array(value)) {
    throw new Error(`${label} must be a Uint8Array.`);
  }
  const buffer = TYPED_ARRAY_BUFFER
    ? (Reflect.apply(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
    : value.buffer;
  if (isDetachedArrayBuffer(buffer)) {
    throw new Error(`${label} must not be backed by a detached ArrayBuffer.`);
  }
  const byteOffset = TYPED_ARRAY_BYTE_OFFSET
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_OFFSET, value, []))
    : value.byteOffset;
  const byteLength = TYPED_ARRAY_BYTE_LENGTH
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_LENGTH, value, []))
    : value.byteLength;
  let view: Uint8Array;
  try {
    view = new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new Error(`${label} must not be backed by a detached ArrayBuffer.`);
  }
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

function copyIntrinsicBufferLike(value: unknown): Uint8Array | null {
  if (isIntrinsicUint8Array(value)) {
    return copyIntrinsicUint8Array(value, 'V5 store image bytes');
  }
  if (value && typeof value === 'object') {
    if (hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value)) {
      const ab = value as ArrayBuffer;
      if (isDetachedArrayBuffer(ab)) {
        throw new Error(
          'V5 store image bytes must not be backed by a detached ArrayBuffer.'
        );
      }
      const len = Number(Reflect.apply(ARRAY_BUFFER_BYTE_LENGTH!, ab, []));
      const copy = new Uint8Array(len);
      copy.set(new Uint8Array(ab, 0, len));
      return copy;
    }
    if (hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)) {
      const sab = value as SharedArrayBuffer;
      const len = Number(
        Reflect.apply(SHARED_ARRAY_BUFFER_BYTE_LENGTH!, sab, [])
      );
      const copy = new Uint8Array(len);
      copy.set(new Uint8Array(sab, 0, len));
      return copy;
    }
  }
  return null;
}

function snapshotMetaValue(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>()
): CborValue {
  if (depth > MAX_META_DEPTH) {
    throw new Error(
      'V5 transaction object meta exceeds maximum nesting depth.'
    );
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('V5 transaction object meta numbers must be finite.');
    }
    return value;
  }
  if (isIntrinsicUint8Array(value)) {
    return copyIntrinsicUint8Array(value, 'V5 transaction meta bytes');
  }
  if (typeof value !== 'object') {
    throw new Error(
      'V5 transaction object meta contains an unsupported value.'
    );
  }
  if (seen.has(value)) {
    throw new Error(
      'V5 transaction object meta must not contain circular references.'
    );
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      const out: CborValue[] = [];
      for (let i = 0; i < len; i += 1) {
        if (value.length !== len || !hasOwn(value, i)) {
          throw new Error('V5 transaction object meta arrays must be dense.');
        }
        out.push(snapshotMetaValue(value[i], depth + 1, seen));
      }
      if (value.length !== len) {
        throw new Error(
          'V5 transaction object meta arrays must not mutate during snapshotting.'
        );
      }
      return out;
    }
    if (!isPlainRecord(value) || hasOwn(value, 'toJSON')) {
      throw new Error('V5 transaction object meta must contain plain objects.');
    }
    const out: Record<string, CborValue> = {};
    for (const key of Object.keys(value)) {
      defineOwnDataProperty(
        out as Record<string, unknown>,
        key,
        snapshotMetaValue(value[key], depth + 1, seen)
      );
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function snapshotObjectInput(object: unknown): KnowledgeObjectInput {
  if (!isPlainRecord(object) || hasOwn(object, 'toJSON')) {
    throw new Error('V5 transaction object must be a plain object.');
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(object)) {
    defineOwnDataProperty(out, key, object[key]);
  }
  if (!hasOwn(out, 'bytes')) {
    throw new Error('V5 transaction object bytes must be a Uint8Array.');
  }
  const copiedBytes = copyIntrinsicUint8Array(
    out.bytes,
    'V5 transaction object bytes'
  );
  const rawMeta = hasOwn(out, 'meta') ? out.meta : undefined;
  if (!isPlainRecord(rawMeta) || hasOwn(rawMeta, 'toJSON')) {
    throw new Error('V5 transaction object meta must be a plain object.');
  }
  const copiedMeta = snapshotMetaValue(rawMeta) as Record<string, CborValue>;
  defineOwnDataProperty(out, 'bytes', copiedBytes);
  defineOwnDataProperty(out, 'meta', copiedMeta);
  return out as unknown as KnowledgeObjectInput;
}

function assertOptionalPersist(
  persist: unknown
): ((image: KnowledgeSnapshotV5) => void) | undefined {
  if (persist !== undefined && typeof persist !== 'function') {
    throw new Error('V5 store persist callback must be a function.');
  }
  return persist as ((image: KnowledgeSnapshotV5) => void) | undefined;
}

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
    const persistFn = assertOptionalPersist(persist);
    const next = fastForwardKnowledgeImageV5(
      this.current,
      remote,
      localKeyringRoot,
      remoteKeyringRoot
    ).image;
    if (persistFn) persistFn(cloneImage(next));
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
    const persistFn = assertOptionalPersist(persist);
    const result: KnowledgeMergeResultV1 = applyKnowledgeSyncMergeV5(
      this.current,
      remote,
      ancestor,
      options,
      localKeyringRoot,
      remoteKeyringRoot,
      ancestorKeyringRoot
    );
    if (persistFn) persistFn(cloneImage(result.image));
    this.current = result.image;
    return this.snapshot();
  }

  beginTransaction(
    options: KnowledgeTransactionOptionsV5 = {}
  ): KnowledgeTransactionV5 {
    if (this.active)
      throw new Error('A V5 writer transaction is already active.');
    if (!isPlainRecord(options)) {
      throw new Error('V5 transaction options must be a plain object.');
    }
    const rawActor = hasOwn(options, 'actor') ? options.actor : undefined;
    let actor = 'knolo-transaction';
    if (rawActor !== undefined) {
      if (typeof rawActor !== 'string' || rawActor.trim().length === 0) {
        throw new Error('V5 transaction actor must be a non-empty string.');
      }
      actor = rawActor;
    }
    const tx = new KnowledgeTransactionV5(this, this.current, actor);
    this.active = tx;
    return tx;
  }

  commit(
    transaction: KnowledgeTransactionV5,
    persist?: (image: KnowledgeSnapshotV5) => void
  ): KnowledgeSnapshotV5 {
    if (this.active !== transaction || transaction.closed)
      throw new Error('Transaction is not active on this store.');
    const persistFn = assertOptionalPersist(persist);
    if (this.current.commitDigest !== transaction.baseCommitDigest) {
      this.active = undefined;
      transaction.closed = true;
      throw new Error(
        'V5 transaction conflict: base commit is no longer current.'
      );
    }
    const next = createKnowledgeImageV5({
      baseImage: this.current,
      views:
        transaction.objects.length === 0
          ? this.current.commit.views
          : undefined,
      objects: transaction.objects,
      actor: transaction.actor,
    });
    if (persistFn) persistFn(cloneImage(next));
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
    this.objects.push(snapshotObjectInput(object));
    return this;
  }

  addObjects(objects: KnowledgeObjectInput[]): this {
    this.assertOpen();
    if (!Array.isArray(objects)) {
      throw new Error('V5 transaction objects must be an array.');
    }
    const len = objects.length;
    const staged: KnowledgeObjectInput[] = [];
    for (let i = 0; i < len; i += 1) {
      if (objects.length !== len || !hasOwn(objects, i)) {
        throw new Error(
          'V5 transaction objects array must be dense and immutable during staging.'
        );
      }
      staged.push(snapshotObjectInput(objects[i]));
    }
    if (objects.length !== len) {
      throw new Error(
        'V5 transaction objects array must not mutate during staging.'
      );
    }
    for (const item of staged) {
      this.objects.push(item);
    }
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
  const directBytes = copyIntrinsicBufferLike(image);
  if (directBytes !== null) {
    return mountKnowledgeImageV5(directBytes);
  }
  if (isPlainRecord(image) && hasOwn(image, 'bytes')) {
    return mountKnowledgeImageV5(
      copyIntrinsicUint8Array(image.bytes, 'V5 store image bytes')
    );
  }
  throw new Error(
    'V5 store image must be a mounted image, Uint8Array, or ArrayBuffer.'
  );
}
