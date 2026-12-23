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
import { basename, dirname } from 'node:path';
import { types } from 'node:util';
import { writeFileDurablySync } from './durable_write.node.js';
import {
  applyKnowledgeKeyRotationV5,
  applyKnowledgeKeyRotationV5Async,
  authorityKeyringRootV1,
  deserializeAuthorityKeyringV1,
  serializeAuthorityKeyringV1,
  type KnowledgeAuthorityKeyV1,
  type KnowledgeAuthorityKeyringV1,
  type KnowledgeKeyRotationRecordV1,
  type KnowledgeKeyRotationVerificationOptionsV1,
  type KnowledgeKeyRotationAsyncVerificationOptionsV1,
} from './knowledge_key_rotation_v5.js';

export class DurableAuthorityKeyringStoreV5 {
  private readonly lockPath: string;
  private closed = false;

  private constructor(
    private readonly filePath: string,
    private current: KnowledgeAuthorityKeyringV1
  ) {
    this.lockPath = `${filePath}.lock`;
  }

  static open(
    filePath: string,
    initial?: KnowledgeAuthorityKeyringV1
  ): DurableAuthorityKeyringStoreV5 {
    validateStoreFilePath(filePath, 'V5 authority keyring');
    const lockPath = `${filePath}.lock`;
    mkdirSync(dirname(filePath), { recursive: true });
    acquireLock(lockPath, filePath, 'V5 authority keyring');
    try {
      const bytes = readRegularFileSync(filePath, 'V5 authority keyring');
      const keyring = deserializeAuthorityKeyringV1(bytes);
      return new DurableAuthorityKeyringStoreV5(filePath, keyring);
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code !== 'ENOENT' ||
        initial === undefined
      ) {
        releaseLockQuietly(lockPath);
        throw error;
      }
      try {
        const verified = snapshotVerifiedKeyring(initial);
        const store = new DurableAuthorityKeyringStoreV5(filePath, verified);
        store.persist();
        return store;
      } catch (initialError) {
        releaseLockQuietly(lockPath);
        throw initialError;
      }
    }
  }

  snapshot(): KnowledgeAuthorityKeyringV1 {
    this.assertOpen();
    return cloneKeyring(this.current);
  }

  get root(): string {
    this.assertOpen();
    return authorityKeyringRootV1(this.current);
  }

  appendRotation(
    record: KnowledgeKeyRotationRecordV1,
    options: KnowledgeKeyRotationVerificationOptionsV1
  ): KnowledgeAuthorityKeyringV1 {
    this.assertOpen();
    const next = applyKnowledgeKeyRotationV5(this.current, record, options);
    this.persist(next);
    this.current = next;
    return this.snapshot();
  }

  async appendRotationAsync(
    record: KnowledgeKeyRotationRecordV1,
    options: KnowledgeKeyRotationAsyncVerificationOptionsV1
  ): Promise<KnowledgeAuthorityKeyringV1> {
    this.assertOpen();
    const baseSequence = this.current.sequence;
    const next = await applyKnowledgeKeyRotationV5Async(
      this.current,
      record,
      options
    );
    this.assertOpen();
    if (this.current.sequence !== baseSequence) {
      throw new Error(
        'V5 authority keyring changed while rotation verification was pending.'
      );
    }
    this.persist(next);
    this.current = next;
    return this.snapshot();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    rmSync(this.lockPath, { force: true });
  }

  private persist(keyring: KnowledgeAuthorityKeyringV1 = this.current): void {
    writeFileDurablySync(this.filePath, serializeAuthorityKeyringV1(keyring));
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('V5 authority keyring is closed.');
  }
}

const LONE_SURROGATE_RE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

function validateStoreFilePath(filePath: string, label: string): void {
  if (
    typeof filePath !== 'string' ||
    filePath.trim().length === 0 ||
    filePath.includes('\0') ||
    LONE_SURROGATE_RE.test(filePath)
  ) {
    throw new Error(
      `${label} filePath must be a non-empty string without NUL bytes.`
    );
  }
  const base = basename(filePath);
  if (
    filePath.endsWith('/') ||
    filePath.endsWith('\\') ||
    filePath === '.' ||
    filePath === '..' ||
    base === '' ||
    base === '.' ||
    base === '..'
  ) {
    throw new Error(
      `${label} filePath must name a file rather than a directory path.`
    );
  }
}

function acquireLock(lockPath: string, filePath: string, label: string): void {
  let created = false;
  try {
    const lockFd = openSync(lockPath, 'wx');
    created = true;
    try {
      writeFileSync(lockFd, `${process.pid}\n`, 'utf8');
    } finally {
      closeSync(lockFd);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(`${label} is already locked: ${filePath}.`);
    }
    if (created) releaseLockQuietly(lockPath);
    throw error;
  }
}

function releaseLockQuietly(lockPath: string): void {
  try {
    rmSync(lockPath, { force: true });
  } catch {
    // Preserve the original failure.
  }
}

function readRegularFileSync(filePath: string, label: string): Uint8Array {
  const flags = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);
  let fd: number;
  try {
    fd = openSync(filePath, flags);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EISDIR') {
      throw new Error(`${label} path is not a regular file: ${filePath}.`);
    }
    throw error;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) {
      throw new Error(`${label} path is not a regular file: ${filePath}.`);
    }
    return new Uint8Array(readFileSync(fd));
  } finally {
    closeSync(fd);
  }
}

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (
  Error as ErrorConstructor & { isError?: (v: unknown) => boolean }
).isError;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
  } catch {
    return false;
  }
  let proto: object | null;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    let parent: object | null;
    try {
      parent = Object.getPrototypeOf(proto);
    } catch {
      return false;
    }
    if (parent !== null) return false;
  }
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value)) {
    return false;
  }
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

function hasOwn(obj: object, key: PropertyKey): boolean {
  return HAS_OWN.call(obj, key);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (!types.isArrayBuffer(buffer)) return false;
  if (
    ARRAY_BUFFER_DETACHED &&
    Reflect.apply(ARRAY_BUFFER_DETACHED, buffer, []) === true
  ) {
    return true;
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyUint8Array(value: unknown): Uint8Array | undefined {
  if (!types.isUint8Array(value)) return undefined;
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (Reflect.apply(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
      : value.buffer;
    if (isDetachedArrayBuffer(buffer)) return undefined;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? Number(Reflect.apply(TYPED_ARRAY_BYTE_OFFSET, value, []))
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? Number(Reflect.apply(TYPED_ARRAY_BYTE_LENGTH, value, []))
      : value.byteLength;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return undefined;
  }
}

function snapshotKeyInput(input: unknown): KnowledgeAuthorityKeyV1 {
  if (!isPlainObject(input)) throw new Error('Malformed V5 authority key.');
  const publicKey = copyUint8Array(ownField(input, 'publicKey'));
  if (!publicKey) throw new Error('Malformed V5 authority key.');
  const notBefore = ownField(input, 'notBefore');
  const notAfter = ownField(input, 'notAfter');
  const revokedAt = ownField(input, 'revokedAt');
  return {
    version: ownField(input, 'version') as 1,
    principal: ownField(input, 'principal') as string,
    keyId: ownField(input, 'keyId') as string,
    algorithm: ownField(input, 'algorithm') as string,
    publicKey,
    ...(notBefore === undefined ? {} : { notBefore: notBefore as number }),
    ...(notAfter === undefined ? {} : { notAfter: notAfter as number }),
    ...(revokedAt === undefined ? {} : { revokedAt: revokedAt as number }),
  };
}

function snapshotRotationInput(input: unknown): KnowledgeKeyRotationRecordV1 {
  if (!isPlainObject(input)) throw new Error('Malformed V5 key rotation.');
  const publicKey = copyUint8Array(ownField(input, 'publicKey'));
  const signature = copyUint8Array(ownField(input, 'signature'));
  if (!publicKey || !signature) throw new Error('Malformed V5 key rotation.');
  const previousKeyId = ownField(input, 'previousKeyId');
  const notAfter = ownField(input, 'notAfter');
  const revokedAt = ownField(input, 'revokedAt');
  return {
    version: ownField(input, 'version') as 1,
    kind: ownField(input, 'kind') as 'key-rotation',
    issuer: ownField(input, 'issuer') as string,
    issuerKeyId: ownField(input, 'issuerKeyId') as string,
    principal: ownField(input, 'principal') as string,
    ...(previousKeyId === undefined
      ? {}
      : { previousKeyId: previousKeyId as string }),
    keyId: ownField(input, 'keyId') as string,
    algorithm: ownField(input, 'algorithm') as string,
    publicKey,
    notBefore: ownField(input, 'notBefore') as number,
    ...(notAfter === undefined ? {} : { notAfter: notAfter as number }),
    ...(revokedAt === undefined ? {} : { revokedAt: revokedAt as number }),
    issuedAt: ownField(input, 'issuedAt') as number,
    expiresAt: ownField(input, 'expiresAt') as number,
    signature,
  };
}

function snapshotVerifiedKeyring(
  initial: unknown
): KnowledgeAuthorityKeyringV1 {
  if (!isPlainObject(initial)) {
    throw new Error('Malformed V5 authority keyring.');
  }
  const version = ownField(initial, 'version');
  const sequence = ownField(initial, 'sequence');
  const rawKeys = ownField(initial, 'keys');
  const rawRotations = ownField(initial, 'rotations');
  if (!Array.isArray(rawKeys) || !Array.isArray(rawRotations)) {
    throw new Error('Malformed V5 authority keyring.');
  }
  const keysLen = rawKeys.length;
  const keys: KnowledgeAuthorityKeyV1[] = [];
  for (let i = 0; i < keysLen; i += 1) {
    if (rawKeys.length !== keysLen || !hasOwn(rawKeys, i)) {
      throw new Error('Malformed V5 authority keyring.');
    }
    keys.push(snapshotKeyInput(rawKeys[i]));
  }
  if (rawKeys.length !== keysLen) {
    throw new Error('Malformed V5 authority keyring.');
  }
  const rotationsLen = rawRotations.length;
  const rotations: KnowledgeKeyRotationRecordV1[] = [];
  for (let i = 0; i < rotationsLen; i += 1) {
    if (rawRotations.length !== rotationsLen || !hasOwn(rawRotations, i)) {
      throw new Error('Malformed V5 authority keyring.');
    }
    rotations.push(snapshotRotationInput(rawRotations[i]));
  }
  if (rawRotations.length !== rotationsLen) {
    throw new Error('Malformed V5 authority keyring.');
  }
  const snapped = {
    version: version as 1,
    sequence: sequence as number,
    keys,
    rotations,
  };
  return deserializeAuthorityKeyringV1(serializeAuthorityKeyringV1(snapped));
}

function cloneKeyring(
  keyring: KnowledgeAuthorityKeyringV1
): KnowledgeAuthorityKeyringV1 {
  return {
    version: keyring.version,
    sequence: keyring.sequence,
    keys: keyring.keys.map((key) => ({
      ...key,
      publicKey: new Uint8Array(key.publicKey),
    })),
    rotations: keyring.rotations.map((record) => ({
      ...record,
      publicKey: new Uint8Array(record.publicKey),
      signature: new Uint8Array(record.signature),
    })),
  };
}
