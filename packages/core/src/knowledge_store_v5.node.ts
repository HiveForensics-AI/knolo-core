import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { types } from 'node:util';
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

const MAX_IMAGE_STORE_BYTES = 64 * 1024 * 1024;
const READ_CHUNK_BYTES = 65536;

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
      filePath === '..' ||
      filePath.endsWith('/.') ||
      filePath.endsWith('\\.') ||
      filePath.endsWith('/..') ||
      filePath.endsWith('\\..')
    ) {
      throw new Error(
        'V5 durable store filePath must name a file rather than a directory path.'
      );
    }
    if (!isPlainObject(options)) {
      throw new Error('V5 durable store options must be a plain object.');
    }
    let leaseOption: DurableKnowledgeWriterLeaseOptionsV1 | undefined;
    try {
      leaseOption = ownField(options, 'lease') as
        DurableKnowledgeWriterLeaseOptionsV1 | undefined;
    } catch {
      throw new Error('V5 durable store options must be a plain object.');
    }
    assertNotExistingNonRegularFile(filePath);
    const useLease = leaseOption !== undefined;
    const lockPath = `${filePath}.lock`;
    mkdirSync(dirname(filePath), { recursive: true });
    const lease =
      leaseOption !== undefined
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
    const open = this.activeTransaction;
    if (open && !open.closed) {
      if (!open.failed)
        throw new Error(
          'Cannot close V5 durable store with an active transaction. Call commit() or rollback() on it first.'
        );
      // The caller already has the error of that call. Throwing again from a
      // `finally` block would hide it and leave the lock file behind.
      open.rollback();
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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const WEAK_PROBE: object = {};
const WELL_KNOWN_SYMBOLS: ReadonlySet<symbol> = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => (Symbol as unknown as Record<string, unknown>)[key])
    .filter((value): value is symbol => typeof value === 'symbol')
);
const DOM_EXCEPTION_GETTER: (() => unknown) | undefined = (() => {
  if (typeof DOMException !== 'function' || !DOMException.prototype) {
    return undefined;
  }
  for (const prop of ['name', 'message', 'code'] as const) {
    const getter = Object.getOwnPropertyDescriptor(
      DOMException.prototype,
      prop
    )?.get;
    if (typeof getter !== 'function') continue;
    try {
      let threwPlain = false;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        threwPlain = true;
      }
      if (!threwPlain) continue;

      let threwFake = false;
      try {
        REFLECT_APPLY(getter, { name: 'x', message: 'y', code: 1 }, []);
      } catch {
        threwFake = true;
      }
      if (!threwFake) continue;

      REFLECT_APPLY(
        getter,
        Object.setPrototypeOf(new DOMException(''), null),
        []
      );
      REFLECT_APPLY(
        getter,
        Object.setPrototypeOf(new DOMException(''), Object.prototype),
        []
      );
      return getter;
    } catch {
      // Probe failed for this getter; try next.
    }
  }
  return undefined;
})();
const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOMException('')).filter(
      (sym) => !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();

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
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function ownField(value: Record<string, unknown>, key: string): unknown {
  return hasOwn(value, key) ? value[key] : undefined;
}

function hasExoticBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isAsyncFunction(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isExternal(value) ||
      types.isCryptoKey(value) ||
      types.isKeyObject(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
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
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {
      /* not URL */
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
      return true;
    } catch {
      /* not URLSearchParams */
    }
  }
  if (DOM_EXCEPTION_GETTER) {
    try {
      REFLECT_APPLY(DOM_EXCEPTION_GETTER, value, []);
      return true;
    } catch {
      /* not DOMException */
    }
  }
  if (DOM_EXCEPTION_BRAND_SYMBOLS.length > 0) {
    try {
      for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
        if (REFLECT_APPLY(HAS_OWN, value, [sym])) return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  try {
    return types.isArrayBuffer(value);
  } catch {
    return false;
  }
}

function isSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  try {
    return types.isSharedArrayBuffer(value);
  } catch {
    return false;
  }
}

function isUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object') return false;
  try {
    return types.isUint8Array(value);
  } catch {
    return false;
  }
}

const typedArrayCopyWithin = Object.getPrototypeOf(
  Uint8Array.prototype
).copyWithin;

function copyBinaryBytes(value: unknown): Uint8Array | null {
  if (isUint8Array(value)) {
    try {
      if (typeof typedArrayCopyWithin === 'function') {
        REFLECT_APPLY(typedArrayCopyWithin, value, [0, 0, 0]);
      }
      const buffer = typedArrayBufferGetter
        ? (REFLECT_APPLY(typedArrayBufferGetter, value, []) as ArrayBufferLike)
        : value.buffer;
      if (isArrayBuffer(buffer)) {
        REFLECT_APPLY(arrayBufferSlice, buffer, [0, 0]);
      } else if (!isSharedArrayBuffer(buffer)) {
        return null;
      }
      const byteOffset = Number(
        typedArrayByteOffsetGetter
          ? REFLECT_APPLY(typedArrayByteOffsetGetter, value, [])
          : value.byteOffset
      );
      const byteLength = Number(
        typedArrayByteLengthGetter
          ? REFLECT_APPLY(typedArrayByteLengthGetter, value, [])
          : value.byteLength
      );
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
      REFLECT_APPLY(arrayBufferSlice, value, [0, 0]);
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

function assertNotExistingNonRegularFile(filePath: string): void {
  let stat: ReturnType<typeof lstatSync>;
  try {
    stat = lstatSync(filePath, { bigint: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  if (stat.isSymbolicLink() || stat.isDirectory() || !stat.isFile()) {
    throw new Error(
      `V5 durable store path is not a regular file: ${filePath}.`
    );
  }
}

function readRegularFileSync(filePath: string): Uint8Array {
  const lstat = lstatSync(filePath, { bigint: true });
  if (lstat.isSymbolicLink() || !lstat.isFile()) {
    throw new Error(
      `V5 durable store path is not a regular file: ${filePath}.`
    );
  }
  const flags =
    fsConstants.O_RDONLY |
    (fsConstants.O_NONBLOCK ?? 0) |
    (fsConstants.O_NOFOLLOW ?? 0);
  let fd: number;
  try {
    fd = openSync(filePath, flags);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ELOOP' || code === 'EISDIR') {
      throw new Error(
        `V5 durable store path is not a regular file: ${filePath}.`
      );
    }
    throw error;
  }
  try {
    const stat = fstatSync(fd, { bigint: true });
    if (!stat.isFile()) {
      throw new Error(
        `V5 durable store path is not a regular file: ${filePath}.`
      );
    }
    const sameDev =
      lstat.dev === 0n || stat.dev === 0n || lstat.dev === stat.dev;
    if (
      !sameDev ||
      (lstat.ino !== 0n && stat.ino !== 0n && lstat.ino !== stat.ino)
    ) {
      throw new Error(
        `V5 durable store path changed during open: ${filePath}.`
      );
    }
    if (stat.size > BigInt(MAX_IMAGE_STORE_BYTES)) {
      throw new Error(
        `V5 durable store exceeds ${MAX_IMAGE_STORE_BYTES} bytes.`
      );
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    const scratch = new Uint8Array(READ_CHUNK_BYTES);
    while (true) {
      const remaining = MAX_IMAGE_STORE_BYTES + 1 - total;
      const toRead = Math.min(remaining, scratch.byteLength);
      const bytesRead = readSync(fd, scratch, 0, toRead, null);
      if (bytesRead <= 0) break;
      total += bytesRead;
      if (total > MAX_IMAGE_STORE_BYTES) {
        throw new Error(
          `V5 durable store exceeds ${MAX_IMAGE_STORE_BYTES} bytes.`
        );
      }
      const owned = new Uint8Array(bytesRead);
      owned.set(scratch.subarray(0, bytesRead));
      chunks.push(owned);
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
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
  if (isPlainObject(initial)) {
    let rawBytes: unknown;
    try {
      rawBytes = hasOwn(initial, 'bytes') ? initial.bytes : undefined;
    } catch {
      rawBytes = undefined;
    }
    const nested = copyBinaryBytes(rawBytes);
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

  /** @internal The last addObject(), addObjects() or commit() threw. */
  failed = false;

  constructor(
    private readonly store: DurableKnowledgeImageStoreV5,
    private readonly inner: KnowledgeTransactionV5
  ) {}

  /** @internal */
  ownsInner(transaction: KnowledgeTransactionV5): boolean {
    return this.inner === transaction;
  }

  addObject(object: Parameters<KnowledgeTransactionV5['addObject']>[0]): this {
    this.track(() => this.inner.addObject(object));
    return this;
  }

  addObjects(
    objects: Parameters<KnowledgeTransactionV5['addObjects']>[0]
  ): this {
    this.track(() => this.inner.addObjects(objects));
    return this;
  }

  commit(): KnowledgeSnapshotV5 {
    return this.track(() => this.store.commit(this.inner));
  }

  rollback(): void {
    this.inner.rollback();
    this.store.release(this);
  }

  /** Sets `failed` only after the call threw: close() must refuse a running commit. */
  private track<T>(call: () => T): T {
    this.failed = false;
    try {
      return call();
    } catch (error) {
      this.failed = true;
      throw error;
    }
  }
}
