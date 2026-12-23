import { randomBytes } from 'node:crypto';
import { types } from 'node:util';
import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  writeSync,
} from 'node:fs';
import { dirname, basename, join } from 'node:path';

let tempCounter = 0;

const TYPED_ARRAY_PROTOTYPE = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTOTYPE,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTOTYPE,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTOTYPE,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const LONE_SURROGATE_RE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const MAX_TEMP_BASE_PREFIX = 120;

/**
 * Replace a file through a flushed exclusive temporary file in the same
 * directory.
 *
 * The temporary file is created and flushed through one writable `'wx'`
 * descriptor so concurrent calls cannot collide, pre-existing symlinks at the
 * temp path are never followed, and Windows accepts the flush without EPERM.
 */
export function writeFileDurablySync(
  filePath: string,
  bytes: Uint8Array
): void {
  if (
    typeof filePath !== 'string' ||
    filePath.trim().length === 0 ||
    filePath.includes('\0') ||
    LONE_SURROGATE_RE.test(filePath)
  ) {
    throw new Error(
      'writeFileDurablySync: filePath must be a non-empty string without NUL bytes.'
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
      'writeFileDurablySync: filePath must name a file rather than a directory path.'
    );
  }
  if (!isUint8Array(bytes)) {
    throw new Error('writeFileDurablySync: bytes must be a Uint8Array.');
  }
  const snapshot = snapshotUint8Array(bytes);

  tempCounter = (tempCounter + 1) >>> 0;
  const nonce = randomBytes(6).toString('hex');
  const dir = dirname(filePath);
  const tempSuffix = `.${process.pid}.${Date.now()}.${tempCounter}.${nonce}.tmp`;
  const tempPath =
    base.length <= MAX_TEMP_BASE_PREFIX
      ? `${filePath}${tempSuffix}`
      : join(dir, `.knolo-tmp-${base.slice(0, 64)}${tempSuffix}`);
  mkdirSync(dir, { recursive: true });

  let tempCreated = false;
  let renamed = false;
  try {
    const fd = openSync(tempPath, 'wx');
    tempCreated = true;
    try {
      writeAllSync(fd, snapshot);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tempPath, filePath);
    renamed = true;
    // Windows cannot flush a directory handle opened by Node. Elsewhere the
    // flush makes the rename durable, so its failure is still reported.
    if (process.platform !== 'win32') flushDir(dir);
  } catch (error) {
    if (tempCreated && !renamed) {
      try {
        rmSync(tempPath, { force: true });
      } catch {
        // Preserve the original write/fsync/rename failure.
      }
    }
    throw error;
  }
}

function isUint8Array(value: unknown): value is Uint8Array {
  return types.isUint8Array(value);
}

function snapshotUint8Array(bytes: Uint8Array): Uint8Array {
  const buffer = TYPED_ARRAY_BUFFER_GETTER
    ? (Reflect.apply(TYPED_ARRAY_BUFFER_GETTER, bytes, []) as ArrayBufferLike)
    : bytes.buffer;
  if (isDetachedBuffer(buffer)) {
    throw new Error(
      'writeFileDurablySync: bytes must not be backed by a detached ArrayBuffer.'
    );
  }
  const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_OFFSET_GETTER, bytes, []))
    : bytes.byteOffset;
  const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_LENGTH_GETTER, bytes, []))
    : bytes.byteLength;
  let view: Uint8Array;
  try {
    view = new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new Error(
      'writeFileDurablySync: bytes must not be backed by a detached ArrayBuffer.'
    );
  }
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

function isDetachedBuffer(buffer: ArrayBufferLike): boolean {
  if (!types.isArrayBuffer(buffer)) return false;
  if (
    ARRAY_BUFFER_DETACHED_GETTER &&
    Reflect.apply(ARRAY_BUFFER_DETACHED_GETTER, buffer, []) === true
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

function writeAllSync(fd: number, bytes: Uint8Array): void {
  let offset = 0;
  while (offset < bytes.byteLength) {
    const written = writeSync(fd, bytes, offset, bytes.byteLength - offset);
    if (written <= 0) {
      throw new Error('writeFileDurablySync: short write returned 0 bytes.');
    }
    offset += written;
  }
}

function flushDir(dir: string): void {
  const fd = openSync(dir, 'r');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
