import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { writeFileDurablySync } from './durable_write.node.js';
import {
  KnowledgeImageStoreV5,
  KnowledgeTransactionV5,
  type KnowledgeSnapshotV5,
  type KnowledgeTransactionOptionsV5,
} from './knowledge_store_v5.js';
import type { KnowledgeImageV5 } from './knowledge_image_v5.js';
import type { Digest } from './knowledge_image_v5.js';
import type { KnowledgeSyncPlanV1 } from './knowledge_sync_v5.js';
import type { KnowledgeMergeApplyOptionsV1 } from './knowledge_merge_v5.js';
import {
  DurableKnowledgeWriterLeaseV5,
  type DurableKnowledgeWriterLeaseOptionsV1,
} from './knowledge_lease_v5.node.js';

export type DurableKnowledgeImageStoreOptionsV5 = {
  lease?: DurableKnowledgeWriterLeaseOptionsV1;
};

export class DurableKnowledgeImageStoreV5 {
  private readonly store: KnowledgeImageStoreV5;
  private readonly lockPath?: string;
  private readonly lease?: DurableKnowledgeWriterLeaseV5;
  private activeTransaction?: DurableKnowledgeTransactionV5;
  private closed = false;

  private constructor(
    private readonly filePath: string,
    initial: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
    lease?: DurableKnowledgeWriterLeaseV5
  ) {
    this.store = new KnowledgeImageStoreV5(initial);
    this.lease = lease;
    if (!lease) this.lockPath = `${filePath}.lock`;
  }

  static open(
    filePath: string,
    initial?: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
    options: DurableKnowledgeImageStoreOptionsV5 = {}
  ): DurableKnowledgeImageStoreV5 {
    if (
      typeof filePath !== 'string' ||
      !filePath.trim() ||
      filePath.includes('\0')
    ) {
      throw new Error(
        'V5 durable store filePath must be a non-empty string without NUL bytes.'
      );
    }
    if (!isPlainObject(options)) {
      throw new Error('V5 durable store options must be a plain object.');
    }
    const leaseOption = ownField(options, 'lease') as
      | DurableKnowledgeWriterLeaseOptionsV1
      | undefined;
    const useLease = leaseOption !== undefined;
    const lockPath = `${filePath}.lock`;
    mkdirSync(dirname(filePath), { recursive: true });
    const lease = useLease
      ? DurableKnowledgeWriterLeaseV5.acquire(lockPath, leaseOption)
      : acquireLegacyLock(lockPath, filePath);

    try {
      const bytes = readRegularFileSync(filePath);
      const store = new DurableKnowledgeImageStoreV5(
        filePath,
        bytes,
        useLease ? lease : undefined
      );
      return store;
    } catch (error) {
      try {
        if (
          (error as NodeJS.ErrnoException).code === 'ENOENT' &&
          initial !== undefined
        ) {
          const store = new DurableKnowledgeImageStoreV5(
            filePath,
            imageBytes(initial),
            useLease ? lease : undefined
          );
          store.persist(store.snapshot());
          return store;
        }
      } catch (initialError) {
        releaseLock(lease, lockPath, useLease);
        throw initialError;
      }
      releaseLock(lease, lockPath, useLease);
      throw error;
    }
  }

  snapshot(): KnowledgeSnapshotV5 {
    this.assertOpen();
    return this.store.snapshot();
  }

  get stateRoot(): string {
    this.assertOpen();
    return this.store.stateRoot;
  }

  syncPlan(
    remote: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
    localKeyringRoot?: Digest,
    remoteKeyringRoot?: Digest
  ): KnowledgeSyncPlanV1 {
    this.assertOpen();
    return this.store.syncPlan(remote, localKeyringRoot, remoteKeyringRoot);
  }

  fastForward(
    remote: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
    localKeyringRoot?: Digest,
    remoteKeyringRoot?: Digest
  ): KnowledgeSnapshotV5 {
    this.assertOpen();
    if (this.activeTransaction && !this.activeTransaction.closed)
      throw new Error(
        'Cannot fast-forward a V5 store with an active writer transaction.'
      );
    return this.store.fastForward(
      remote,
      localKeyringRoot,
      remoteKeyringRoot,
      (image) => this.persist(image)
    );
  }

  merge(
    remote: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
    ancestor: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
    options: KnowledgeMergeApplyOptionsV1,
    localKeyringRoot?: Digest,
    remoteKeyringRoot?: Digest,
    ancestorKeyringRoot?: Digest
  ): KnowledgeSnapshotV5 {
    this.assertOpen();
    if (this.activeTransaction && !this.activeTransaction.closed)
      throw new Error(
        'Cannot merge a V5 durable store with an active writer transaction.'
      );
    return this.store.merge(
      remote,
      ancestor,
      options,
      localKeyringRoot,
      remoteKeyringRoot,
      ancestorKeyringRoot,
      (image) => this.persist(image)
    );
  }

  beginTransaction(
    options: KnowledgeTransactionOptionsV5 = {}
  ): DurableKnowledgeTransactionV5 {
    this.assertOpen();
    const transaction = new DurableKnowledgeTransactionV5(
      this,
      this.store.beginTransaction(options)
    );
    this.activeTransaction = transaction;
    return transaction;
  }

  close(): void {
    if (this.closed) return;
    if (this.activeTransaction && !this.activeTransaction.closed) {
      throw new Error(
        'Cannot close V5 durable store with an active transaction.'
      );
    }
    this.closed = true;
    if (this.lease) this.lease.release();
    else rmSync(this.lockPath!, { force: true });
  }

  commit(transaction: KnowledgeTransactionV5): KnowledgeSnapshotV5 {
    this.assertOpen();
    if (
      !this.activeTransaction ||
      this.activeTransaction.closed ||
      !this.activeTransaction.ownsInner(transaction)
    ) {
      throw new Error(
        'V5 durable store transaction does not belong to this store or is not active.'
      );
    }
    try {
      return transaction.commitWith((image) => this.persist(image));
    } finally {
      if (transaction.closed) this.activeTransaction = undefined;
    }
  }

  release(transaction: DurableKnowledgeTransactionV5): void {
    if (this.activeTransaction === transaction)
      this.activeTransaction = undefined;
  }

  private persist(image: KnowledgeSnapshotV5): void {
    writeFileDurablySync(this.filePath, image.bytes);
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('V5 durable store is closed.');
    this.lease?.assertActive();
  }
}

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get
    : undefined;
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype) as object;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get as ((this: unknown) => ArrayBufferLike) | undefined;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get as ((this: unknown) => number) | undefined;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get as ((this: unknown) => number) | undefined;
const uint8Set = Uint8Array.prototype.set;
const arrayBufferSlice = ArrayBuffer.prototype.slice;

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: Record<string, unknown>, key: string): unknown {
  return hasOwn(value, key) ? value[key] : undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof ArrayBuffer) return true;
  try {
    return typeof arrayBufferByteLengthGetter?.call(value) === 'number';
  } catch {
    return false;
  }
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !sharedArrayBufferByteLengthGetter ||
    !value ||
    typeof value !== 'object'
  ) {
    return false;
  }
  if (
    typeof SharedArrayBuffer !== 'undefined' &&
    value instanceof SharedArrayBuffer
  ) {
    return true;
  }
  try {
    return typeof sharedArrayBufferByteLengthGetter.call(value) === 'number';
  } catch {
    return false;
  }
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof Uint8Array) return true;
  try {
    return typedArrayTagGetter?.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function copyBinaryBytes(value: unknown): Uint8Array | null {
  if (isUint8Array(value)) {
    if (
      !typedArrayBufferGetter ||
      !typedArrayByteOffsetGetter ||
      !typedArrayByteLengthGetter
    ) {
      return null;
    }
    try {
      const buffer = typedArrayBufferGetter.call(value);
      const byteOffset = typedArrayByteOffsetGetter.call(value);
      const byteLength = typedArrayByteLengthGetter.call(value);
      if (isArrayBuffer(buffer)) {
        arrayBufferSlice.call(buffer, 0, 0);
      } else if (!isSharedArrayBuffer(buffer)) {
        return null;
      }
      const view = new Uint8Array(buffer, byteOffset, byteLength);
      const copy = new Uint8Array(view.length);
      uint8Set.call(copy, view);
      return copy;
    } catch {
      return null;
    }
  }
  if (isArrayBuffer(value)) {
    try {
      arrayBufferSlice.call(value, 0, 0);
      return Uint8Array.from(new Uint8Array(value));
    } catch {
      return null;
    }
  }
  if (isSharedArrayBuffer(value)) {
    return Uint8Array.from(new Uint8Array(value));
  }
  return null;
}

function readRegularFileSync(filePath: string): Uint8Array {
  const flags = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);
  const fd = openSync(filePath, flags);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) {
      throw new Error(`V5 durable store path is not a regular file: ${filePath}.`);
    }
    return new Uint8Array(readFileSync(fd));
  } finally {
    closeSync(fd);
  }
}

function acquireLegacyLock(lockPath: string, filePath: string): undefined {
  let lockFd: number | undefined;
  let created = false;
  try {
    lockFd = openSync(lockPath, 'wx');
    created = true;
    try {
      writeFileSync(lockFd, `${process.pid}\n`, 'utf8');
    } finally {
      closeSync(lockFd);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(`V5 store is already locked: ${filePath}.`);
    }
    if (created) {
      try {
        rmSync(lockPath, { force: true });
      } catch {
        // Preserve original lock write error.
      }
    }
    throw error;
  }
}

function releaseLock(
  lease: DurableKnowledgeWriterLeaseV5 | undefined,
  lockPath: string,
  leased: boolean
): void {
  if (leased) lease?.release();
  else rmSync(lockPath, { force: true });
}

function imageBytes(
  initial: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): Uint8Array {
  const direct = copyBinaryBytes(initial);
  if (direct) return direct;
  if (isPlainObject(initial) && hasOwn(initial, 'bytes')) {
    const nested = copyBinaryBytes(initial.bytes);
    if (nested) return nested;
  }
  throw new Error('V5 durable store initial image must be a valid image or non-detached binary buffer.');
}

export class DurableKnowledgeTransactionV5 {
  readonly baseCommitDigest = this.inner.baseCommitDigest;
  readonly actor = this.inner.actor;

  get closed(): boolean {
    return this.inner.closed;
  }

  constructor(
    private readonly store: DurableKnowledgeImageStoreV5,
    private readonly inner: KnowledgeTransactionV5
  ) {}

  /** @internal */
  ownsInner(transaction: KnowledgeTransactionV5): boolean {
    return this.inner === transaction;
  }

  addObject(object: Parameters<KnowledgeTransactionV5['addObject']>[0]): this {
    this.inner.addObject(object);
    return this;
  }

  addObjects(
    objects: Parameters<KnowledgeTransactionV5['addObjects']>[0]
  ): this {
    this.inner.addObjects(objects);
    return this;
  }

  commit(): KnowledgeSnapshotV5 {
    return this.store.commit(this.inner);
  }

  rollback(): void {
    this.inner.rollback();
    this.store.release(this);
  }
}
