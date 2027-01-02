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

function validateStoreFilePath(filePath: string, label: string): void {
  if (
    typeof filePath !== 'string' ||
    filePath.trim().length === 0 ||
    filePath.includes('\0')
  ) {
    throw new Error(
      `${label} filePath must be a non-empty string without NUL bytes.`
    );
  }
  if (
    filePath.endsWith('/') ||
    filePath.endsWith('\\') ||
    filePath === '.' ||
    filePath === '..'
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


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER = typeof FinalizationRegistry === 'function' ? FinalizationRegistry.prototype.unregister : undefined;
const SENTINEL_TARGET = {};
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (WEAK_REF_DEREF) { try { WEAK_REF_DEREF.call(value); return true; } catch { /* not WeakRef */ } }
  if (FINALIZATION_REGISTRY_UNREGISTER) { try { FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET); return true; } catch { /* not FinalizationRegistry */ } }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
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

function hasOwn(obj: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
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
const arrayBufferSlice = ArrayBuffer.prototype.slice;

function copyUint8Array(value: unknown): Uint8Array | undefined {
  if (!types.isUint8Array(value)) return undefined;
  try {
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
      : value.buffer;
    if (types.isArrayBuffer(buffer)) {
      arrayBufferSlice.call(buffer, 0, 0);
    } else if (!types.isSharedArrayBuffer(buffer)) {
      return undefined;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(value))
      : value.byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(value))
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
  const notBefore = ownField(input, 'notBefore');
  const notAfter = ownField(input, 'notAfter');
  const revokedAt = ownField(input, 'revokedAt');
  return {
    version: ownField(input, 'version') as 1,
    principal: ownField(input, 'principal') as string,
    keyId: ownField(input, 'keyId') as string,
    algorithm: ownField(input, 'algorithm') as string,
    publicKey: publicKey as Uint8Array,
    ...(notBefore === undefined ? {} : { notBefore: notBefore as number }),
    ...(notAfter === undefined ? {} : { notAfter: notAfter as number }),
    ...(revokedAt === undefined ? {} : { revokedAt: revokedAt as number }),
  };
}

function snapshotRotationInput(input: unknown): KnowledgeKeyRotationRecordV1 {
  if (!isPlainObject(input)) throw new Error('Malformed V5 key rotation.');
  const publicKey = copyUint8Array(ownField(input, 'publicKey'));
  const signature = copyUint8Array(ownField(input, 'signature'));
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
    publicKey: publicKey as Uint8Array,
    notBefore: ownField(input, 'notBefore') as number,
    ...(notAfter === undefined ? {} : { notAfter: notAfter as number }),
    ...(revokedAt === undefined ? {} : { revokedAt: revokedAt as number }),
    issuedAt: ownField(input, 'issuedAt') as number,
    expiresAt: ownField(input, 'expiresAt') as number,
    signature: signature as Uint8Array,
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
  const keys: KnowledgeAuthorityKeyV1[] = [];
  for (let i = 0; i < rawKeys.length; i += 1) {
    if (!hasOwn(rawKeys, i)) {
      throw new Error('Malformed V5 authority keyring.');
    }
    keys.push(snapshotKeyInput(rawKeys[i]));
  }
  const rotations: KnowledgeKeyRotationRecordV1[] = [];
  for (let i = 0; i < rawRotations.length; i += 1) {
    if (!hasOwn(rawRotations, i)) {
      throw new Error('Malformed V5 authority keyring.');
    }
    rotations.push(snapshotRotationInput(rawRotations[i]));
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
