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
import { dirname, isAbsolute, resolve } from 'node:path';

function validateDurablePath(filePath: string): void {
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
}

/** Anchor a durable handle before deriving its lock or registering callbacks. */
export function durableFilePath(filePath: string): string {
  // Validate before resolving: an empty path would become the CWD.
  validateDurablePath(filePath);
  // Windows also has drive-relative paths. On POSIX, preserve the kernel's
  // handling of ".." after a symlink instead of collapsing it lexically.
  if (process.platform === 'win32') return resolve(filePath);
  return isAbsolute(filePath) ? filePath : `${process.cwd()}/${filePath}`;
}

let tempCounter = 0;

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
  validateDurablePath(filePath);
  if (!isUint8Array(bytes)) {
    throw new Error('writeFileDurablySync: bytes must be a Uint8Array.');
  }
  if (isDetachedBuffer(bytes.buffer)) {
    throw new Error(
      'writeFileDurablySync: bytes must not be backed by a detached ArrayBuffer.'
    );
  }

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
      writeAllSync(fd, bytes);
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

function isDetachedBuffer(buffer: ArrayBufferLike): boolean {
  if (!types.isArrayBuffer(buffer)) return false;
  if ((buffer as ArrayBuffer & { detached?: boolean }).detached === true) {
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
