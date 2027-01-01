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
    if (
      filePath.endsWith('/') ||
      filePath.endsWith('\\') ||
      filePath === '.' ||
      filePath === '..'
    ) {
      throw new Error(
        'V5 durable store filePath must name a file rather than a directory path.'
      );
    }
    if (!isPlainObject(options)) {
      throw new Error('V5 durable store options must be a plain object.');
    }
    const leaseOption = ownField(options, 'lease') as
      DurableKnowledgeWriterLeaseOptionsV1 | undefined;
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
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: Record<string, unknown>, key: string): unknown {
  return hasOwn(value, key) ? value[key] : undefined;
}

const STORE_OBJ_TO_STRING = Object.prototype.toString;
const STORE_DATE_VALUE_OF = Date.prototype.valueOf;
const STORE_MAP_HAS = Map.prototype.has;
const STORE_SET_HAS = Set.prototype.has;
const STORE_WEAK_MAP_HAS = WeakMap.prototype.has;
const STORE_WEAK_SET_HAS = WeakSet.prototype.has;
const STORE_REGEXP_EXEC = RegExp.prototype.exec;
const STORE_PROMISE_THEN = Promise.prototype.then;
const STORE_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const STORE_NUMBER_VALUE_OF = Number.prototype.valueOf;
const STORE_STRING_VALUE_OF = String.prototype.valueOf;
const STORE_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const STORE_BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const STORE_DATA_VIEW_LEN = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const STORE_WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const STORE_FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STORE_ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const STORE_SENTINEL = {};
const STORE_NOOP = () => {};

function hasExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (STORE_ERROR_IS_ERROR) {
    try {
      if (STORE_ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (STORE_OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  try { STORE_DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { STORE_MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { STORE_SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { STORE_WEAK_MAP_HAS.call(value, STORE_SENTINEL); return true; } catch { /* not WeakMap */ }
  try { STORE_WEAK_SET_HAS.call(value, STORE_SENTINEL); return true; } catch { /* not WeakSet */ }
  try { STORE_REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { STORE_PROMISE_THEN.call(value, STORE_NOOP, STORE_NOOP); return true; } catch { /* not Promise */ }
  if (arrayBufferByteLengthGetter) {
    try { arrayBufferByteLengthGetter.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (sharedArrayBufferByteLengthGetter) {
    try { sharedArrayBufferByteLengthGetter.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (STORE_DATA_VIEW_LEN) {
    try { STORE_DATA_VIEW_LEN.call(value); return true; } catch { /* not DataView */ }
  }
  try { STORE_BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { STORE_NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STORE_STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { STORE_SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (STORE_BIGINT_VALUE_OF) {
    try { STORE_BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  if (STORE_WEAK_REF_DEREF) {
    try { STORE_WEAK_REF_DEREF.call(value); return true; } catch { /* not WeakRef */ }
  }
  if (STORE_FINALIZATION_REGISTRY_UNREGISTER) {
    try { STORE_FINALIZATION_REGISTRY_UNREGISTER.call(value, STORE_SENTINEL); return true; } catch { /* not FinalizationRegistry */ }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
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
    try {
      const buffer = typedArrayBufferGetter?.call(value);
      if (isArrayBuffer(buffer)) {
        arrayBufferSlice.call(buffer, 0, 0);
      } else if (!isSharedArrayBuffer(buffer)) {
        return null;
      }
      const byteOffset = Number(typedArrayByteOffsetGetter?.call(value));
      const byteLength = Number(typedArrayByteLengthGetter?.call(value));
      const view = new Uint8Array(buffer, byteOffset, byteLength);
      const copy = new Uint8Array(byteLength);
      copy.set(view);
      return copy;
    } catch {
      return null;
    }
  }
  if (isArrayBuffer(value)) {
    try {
      arrayBufferSlice.call(value, 0, 0);
      const view = new Uint8Array(value);
      const copy = new Uint8Array(view.byteLength);
      copy.set(view);
      return copy;
    } catch {
      return null;
    }
  }
  if (isSharedArrayBuffer(value)) {
    const view = new Uint8Array(value);
    const copy = new Uint8Array(view.byteLength);
    copy.set(view);
    return copy;
  }
  return null;
}

function readRegularFileSync(filePath: string): Uint8Array {
  const flags = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);
  let fd: number;
  try {
    fd = openSync(filePath, flags);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EISDIR') {
      throw new Error(
        `V5 durable store path is not a regular file: ${filePath}.`
      );
    }
    throw error;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) {
      throw new Error(
        `V5 durable store path is not a regular file: ${filePath}.`
      );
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
  try {
    if (leased) lease?.release();
    else rmSync(lockPath, { force: true });
  } catch {
    // Preserve the original failure.
  }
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
  throw new Error(
    'V5 durable store initial image must be a valid image or non-detached binary buffer.'
  );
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
