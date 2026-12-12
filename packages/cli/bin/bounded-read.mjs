import { constants as fsConstants } from 'node:fs';
import { open } from 'node:fs/promises';

const READ_CHUNK_BYTES = 64 * 1024;
const OPEN_READ_FLAGS = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);

export class BoundedFileReadError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BoundedFileReadError';
    this.code = code;
  }
}

export async function readBoundedRegularFile(filePath, maxBytes, options) {
  const { notRegularFileMessage, tooLargeMessage } = options;
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 0 ||
    maxBytes === Number.MAX_SAFE_INTEGER
  ) {
    throw new BoundedFileReadError('TOO_LARGE', tooLargeMessage);
  }
  const openFile = options.openFile ?? ((target, flags) => open(target, flags));
  let handle;
  try {
    handle = await openFile(filePath, OPEN_READ_FLAGS);
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'EISDIR') {
      throw new BoundedFileReadError('NOT_REGULAR_FILE', notRegularFileMessage);
    }
    throw error;
  }

  try {
    const metadata = await handle.stat({ bigint: true });
    if (!metadata.isFile()) {
      throw new BoundedFileReadError('NOT_REGULAR_FILE', notRegularFileMessage);
    }
    if (metadata.size > BigInt(maxBytes)) {
      throw new BoundedFileReadError('TOO_LARGE', tooLargeMessage);
    }

    const chunks = [];
    let totalRead = 0;
    const readCap = maxBytes + 1;
    while (totalRead < readCap) {
      const toRead = Math.min(READ_CHUNK_BYTES, readCap - totalRead);
      const buffer = Buffer.allocUnsafe(toRead);
      const { bytesRead } = await handle.read(buffer, 0, toRead, null);
      if (bytesRead === 0) break;
      totalRead += bytesRead;
      if (totalRead > maxBytes) {
        throw new BoundedFileReadError('TOO_LARGE', tooLargeMessage);
      }
      chunks.push(buffer.subarray(0, bytesRead));
    }

    if (chunks.length === 0) return new Uint8Array(0);
    const out = new Uint8Array(totalRead);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  } finally {
    await handle.close();
  }
}
