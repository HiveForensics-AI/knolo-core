import { constants as fsConstants } from 'node:fs';
import { open } from 'node:fs/promises';

const READ_CHUNK_BYTES = 64 * 1024;
const OPEN_READ_FLAGS = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);

export type BoundedFileReadErrorCode = 'NOT_REGULAR_FILE' | 'TOO_LARGE';

export class BoundedFileReadError extends Error {
  readonly code: BoundedFileReadErrorCode;

  constructor(code: BoundedFileReadErrorCode, message: string) {
    super(message);
    this.name = 'BoundedFileReadError';
    this.code = code;
  }
}

export type BoundedFileHandle = {
  stat(options: { bigint: true }): Promise<{ isFile(): boolean; size: bigint }>;
  read(
    buffer: Uint8Array,
    offset: number,
    length: number,
    position: number | null
  ): Promise<{ bytesRead: number }>;
  close(): Promise<void>;
};

export type OpenBoundedFile = (
  filePath: string,
  flags: number
) => Promise<BoundedFileHandle>;

export async function readBoundedRegularFile(
  filePath: string,
  maxBytes: number,
  options: {
    notRegularFileMessage: string;
    tooLargeMessage: string;
    openFile?: OpenBoundedFile;
  }
): Promise<Uint8Array> {
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 0 ||
    maxBytes === Number.MAX_SAFE_INTEGER
  ) {
    throw new BoundedFileReadError('TOO_LARGE', options.tooLargeMessage);
  }
  const openFile = options.openFile ?? ((target, flags) => open(target, flags));
  let handle: BoundedFileHandle;
  try {
    handle = await openFile(filePath, OPEN_READ_FLAGS);
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'EISDIR'
    ) {
      throw new BoundedFileReadError(
        'NOT_REGULAR_FILE',
        options.notRegularFileMessage
      );
    }
    throw error;
  }

  try {
    const metadata = await handle.stat({ bigint: true });
    if (!metadata.isFile()) {
      throw new BoundedFileReadError(
        'NOT_REGULAR_FILE',
        options.notRegularFileMessage
      );
    }
    if (metadata.size > BigInt(maxBytes)) {
      throw new BoundedFileReadError('TOO_LARGE', options.tooLargeMessage);
    }

    const chunks: Uint8Array[] = [];
    let totalRead = 0;
    const readCap = maxBytes + 1;
    while (totalRead < readCap) {
      const toRead = Math.min(READ_CHUNK_BYTES, readCap - totalRead);
      const buffer = Buffer.allocUnsafe(toRead);
      const { bytesRead } = await handle.read(buffer, 0, toRead, null);
      if (bytesRead === 0) break;
      totalRead += bytesRead;
      if (totalRead > maxBytes) {
        throw new BoundedFileReadError('TOO_LARGE', options.tooLargeMessage);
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
