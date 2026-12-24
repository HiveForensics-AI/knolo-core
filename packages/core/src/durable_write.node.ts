import { randomBytes } from 'node:crypto';
import { types } from 'node:util';
import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { dirname } from 'node:path';

let tempCounter = 0;

// Windows will not rename over a file that another handle still has open, such
// as a reader in another process or a virus scanner. It reports EPERM, EACCES
// or EBUSY until that handle closes, where POSIX replaces the name at once.
const WINDOWS_RENAME_RETRY_MS = [10, 20, 40, 80, 160, 320];
const WINDOWS_RENAME_BUSY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);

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
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

/**
 * Replace a file through a flushed exclusive temporary file in the same
 * directory.
 *
 * The temporary file is created and flushed through one writable `'wx'`
 * descriptor so concurrent calls cannot collide, pre-existing symlinks at the
 * temp path are never followed, and Windows accepts the flush without EPERM.
 * On Windows the final rename waits up to 630 ms in total for another handle
 * on the target to close before the error is reported.
 */
export function writeFileDurablySync(
  filePath: string,
  bytes: Uint8Array
): void {
  if (
    typeof filePath !== 'string' ||
    filePath.trim().length === 0 ||
    filePath.includes('\0')
  ) {
    throw new Error(
      'writeFileDurablySync: filePath must be a non-empty string without NUL bytes.'
    );
  }
  if (
    filePath.endsWith('/') ||
    filePath.endsWith('\\') ||
    filePath === '.' ||
    filePath === '..'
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
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.${tempCounter}.${nonce}.tmp`;
  const dir = dirname(filePath);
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
    renameOverSync(tempPath, filePath);
    renamed = true;
    // Windows cannot flush a directory handle opened by Node. Elsewhere the
    // flush makes the rename durable, so its failure is still reported.
    if (process.platform !== 'win32') flushDir(dir);
  } catch (error) {
    if (tempCreated && !renamed) {
      try {
        removeFileSync(tempPath);
      } catch {
        // Preserve the original write/fsync/rename failure.
      }
    }
    throw error;
  }
}

/**
 * Delete one file if it is there.
 *
 * `rmSync()` in Node 24.0 to 24.13.0 misreads a non-ASCII path on Windows. It
 * leaves the file in place or ends the process without a message, so a lock in a
 * folder such as `C:\Users\José` stayed behind and the store could not be opened
 * again. `unlinkSync()` reads the same path correctly.
 */
export function removeFileSync(filePath: string): void {
  try {
    unlinkSync(filePath);
  } catch (error) {
    if (!isMissingFileError(error)) throw error;
  }
}

function isMissingFileError(error: unknown): boolean {
  try {
    return (error as NodeJS.ErrnoException).code === 'ENOENT';
  } catch {
    return false;
  }
}

function isUint8Array(value: unknown): value is Uint8Array {
  return types.isUint8Array(value);
}

function snapshotUint8Array(bytes: Uint8Array): Uint8Array {
  const buffer = typedArrayBufferGetter
    ? (typedArrayBufferGetter.call(bytes) as ArrayBufferLike)
    : bytes.buffer;
  if (isDetachedBuffer(buffer)) {
    throw new Error(
      'writeFileDurablySync: bytes must not be backed by a detached ArrayBuffer.'
    );
  }
  const byteOffset = typedArrayByteOffsetGetter
    ? Number(typedArrayByteOffsetGetter.call(bytes))
    : bytes.byteOffset;
  const byteLength = typedArrayByteLengthGetter
    ? Number(typedArrayByteLengthGetter.call(bytes))
    : bytes.byteLength;
  const view = new Uint8Array(buffer, byteOffset, byteLength);
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

function isDetachedBuffer(buffer: ArrayBufferLike): boolean {
  if (!types.isArrayBuffer(buffer)) return false;
  if (arrayBufferDetachedGetter) {
    try {
      return Boolean(arrayBufferDetachedGetter.call(buffer));
    } catch {
      return true;
    }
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

function renameOverSync(from: string, to: string): void {
  for (let attempt = 0; ; attempt += 1) {
    try {
      renameSync(from, to);
      return;
    } catch (error) {
      const delay = WINDOWS_RENAME_RETRY_MS[attempt];
      if (
        process.platform !== 'win32' ||
        delay === undefined ||
        !WINDOWS_RENAME_BUSY_CODES.has(
          String((error as NodeJS.ErrnoException).code)
        )
      ) {
        throw error;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, delay);
    }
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
