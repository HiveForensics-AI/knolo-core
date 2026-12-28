import { createHash, randomBytes } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { mkdir, open, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  buildPack,
  mountPackFromBuffer,
  packDigest,
  type Pack,
} from '@knolo/core';
import { CodeImageError } from './errors.js';
import {
  PYTHON_CHUNKER,
  scanWorkspace,
  typescriptChunkerId,
  type CodeChunk,
} from './scan.js';

export const PACK_NAME = 'workspace.knolo';
export const PIN_NAME = 'workspace.pin.json';
const SHA256_DIGEST_PATTERN = /^sha256-[a-f0-9]{64}$/u;
const MAX_PIN_BYTES = 1024 * 1024;
const MAX_PACK_BYTES = 256 * 1024 * 1024;
const READ_CHUNK_BYTES = 64 * 1024;
const VALID_KINDS = new Set([
  'structure',
  'class',
  'method',
  'function',
  'export',
]);
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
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

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function resolveWorkspaceRoot(root: string): string {
  if (typeof root !== 'string' || !root.trim() || root.includes('\0')) {
    throw new CodeImageError(
      'CODE_QUERY',
      'Workspace root must be a non-empty path string.'
    );
  }
  return path.resolve(root);
}

function toUint8ArrayView(bytes: unknown): Uint8Array {
  let isU8 = false;
  if (ArrayBuffer.isView(bytes)) {
    if (TYPED_ARRAY_TAG) {
      try {
        isU8 = TYPED_ARRAY_TAG.call(bytes) === 'Uint8Array';
      } catch {
        isU8 = false;
      }
    } else {
      isU8 = bytes instanceof Uint8Array;
    }
  }
  if (!isU8) {
    throw new CodeImageError(
      'CODE_PACK_INVALID',
      'bytes must be a Uint8Array.'
    );
  }
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(bytes) as ArrayBufferLike)
      : (bytes as Uint8Array).buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (TYPED_ARRAY_BYTE_OFFSET.call(bytes) as number)
      : (bytes as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (TYPED_ARRAY_BYTE_LENGTH.call(bytes) as number)
      : (bytes as Uint8Array).byteLength;
    return new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new CodeImageError(
      'CODE_PACK_INVALID',
      'bytes must be a non-detached Uint8Array.'
    );
  }
}

async function readBoundedRegularFile(
  filePath: string,
  maxBytes: number,
  tooLargeCode: string
): Promise<Buffer> {
  const openFlags = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);
  const handle = await open(filePath, openFlags);
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new CodeImageError(
        tooLargeCode,
        'Code image artifact must be a regular file.'
      );
    }
    if (info.size > maxBytes) {
      throw new CodeImageError(
        tooLargeCode,
        'Code image artifact exceeds maximum allowed size.'
      );
    }
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const want = Math.min(READ_CHUNK_BYTES, maxBytes - total + 1);
      const buffer = Buffer.allocUnsafe(want);
      const { bytesRead } = await handle.read(buffer, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) {
        throw new CodeImageError(
          tooLargeCode,
          'Code image artifact exceeds maximum allowed size.'
        );
      }
      chunks.push(Buffer.from(buffer.subarray(0, bytesRead)));
    }
    return Buffer.concat(chunks, total);
  } finally {
    await handle.close();
  }
}

export type CodePin = {
  version: 1;
  fileSha256: string;
  packDigest: string;
  docs: number;
  chunkers: string[];
};

export type LoadedCodeImage = {
  root: string;
  pack: Pack;
  pin: CodePin;
  chunksByHeading: Map<number, string>;
};

export async function buildCodeImage(root: string): Promise<CodePin> {
  const resolved = resolveWorkspaceRoot(root);
  const chunks = await scanWorkspace(resolved);
  const bytes = await buildPack(
    chunks.map((chunk) => ({
      id: chunk.path,
      heading: headingFor(chunk),
      namespace: chunk.kind,
      text: chunk.text,
    })),
    { format: 4, graph: { enabled: false } }
  );
  const pin: CodePin = {
    version: 1,
    fileSha256: sha256(bytes),
    packDigest: packDigest(mountBytes(bytes)),
    docs: chunks.length,
    chunkers: [PYTHON_CHUNKER, typescriptChunkerId()].sort(),
  };
  const directory = path.join(resolved, '.knolo');
  await mkdir(directory, { recursive: true });
  await writeAtomic(path.join(directory, PACK_NAME), bytes);
  await writeAtomic(
    path.join(directory, PIN_NAME),
    Buffer.from(`${JSON.stringify(pin, null, 2)}\n`, 'utf8')
  );
  return pin;
}

export async function loadCodeImage(root: string): Promise<LoadedCodeImage> {
  const resolved = resolveWorkspaceRoot(root);
  const directory = path.join(resolved, '.knolo');
  let packBytes: Buffer;
  let pinBytes: Buffer;
  try {
    [packBytes, pinBytes] = await Promise.all([
      readBoundedRegularFile(
        path.join(directory, PACK_NAME),
        MAX_PACK_BYTES,
        'CODE_IMAGE_FAILED'
      ),
      readBoundedRegularFile(
        path.join(directory, PIN_NAME),
        MAX_PIN_BYTES,
        'CODE_PIN_MISMATCH'
      ),
    ]);
  } catch (error) {
    if (error instanceof CodeImageError) {
      throw error;
    }
    if (isNotFound(error)) {
      throw new CodeImageError(
        'CODE_NOT_BUILT',
        'No code image pin exists for this workspace.'
      );
    }
    throw new CodeImageError(
      'CODE_IMAGE_FAILED',
      'The code image request failed.'
    );
  }
  let pinText: string;
  try {
    pinText = new TextDecoder('utf-8', { fatal: true })
      .decode(pinBytes)
      .replace(/^\uFEFF/, '');
  } catch {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      'The code image pin is not valid UTF-8.'
    );
  }
  const pin = parsePin(pinText);
  const fileSha256 = sha256(packBytes);
  if (fileSha256 !== pin.fileSha256) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      'The code image bytes do not match the pin.'
    );
  }
  let pack: Pack;
  try {
    pack = mountBytes(packBytes);
  } catch {
    throw new CodeImageError(
      'CODE_PACK_INVALID',
      'The code image could not be mounted.'
    );
  }
  if (packDigest(pack) !== pin.packDigest) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      'The code image digest does not match the pin.'
    );
  }
  if (pack.blocks.length !== pin.docs) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      'The code image document count does not match the pin.'
    );
  }
  return { root: resolved, pack, pin, chunksByHeading: new Map() };
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
}

export function headingFor(chunk: CodeChunk): string {
  if (!isRecordObject(chunk)) {
    throw new CodeImageError('CODE_PACK_INVALID', 'chunk must be an object.');
  }
  const record = chunk;
  const id = hasOwn(record, 'id') ? record.id : undefined;
  const kind = hasOwn(record, 'kind') ? record.kind : undefined;
  const name = hasOwn(record, 'name') ? record.name : undefined;
  const start = hasOwn(record, 'start') ? record.start : undefined;
  const end = hasOwn(record, 'end') ? record.end : undefined;
  if (
    typeof id !== 'string' ||
    !id.trim() ||
    /[[\]\r\n\0]/u.test(id) ||
    typeof kind !== 'string' ||
    !VALID_KINDS.has(kind) ||
    typeof name !== 'string' ||
    !name.trim() ||
    /[\s\r\n\0]/u.test(name) ||
    typeof start !== 'number' ||
    !Number.isSafeInteger(start) ||
    Object.is(start, -0) ||
    start < 1 ||
    typeof end !== 'number' ||
    !Number.isSafeInteger(end) ||
    Object.is(end, -0) ||
    end < start
  ) {
    throw new CodeImageError(
      'CODE_PACK_INVALID',
      'chunk metadata is malformed.'
    );
  }
  return `[${id}] ${kind} ${name} L${start}-L${end}`;
}

export function sha256(bytes: Uint8Array): string {
  const view = toUint8ArrayView(bytes);
  return `sha256-${createHash('sha256').update(view).digest('hex')}`;
}

function mountBytes(bytes: Uint8Array): Pack {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return mountPackFromBuffer(copy);
}

function parsePin(text: string): CodePin {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      'The code image pin is not JSON.'
    );
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      'The code image pin is unreadable.'
    );
  }
  const record = value as Record<string, unknown>;
  const version = hasOwn(record, 'version') ? record.version : undefined;
  const fileSha256 = hasOwn(record, 'fileSha256')
    ? record.fileSha256
    : undefined;
  const packDigest = hasOwn(record, 'packDigest')
    ? record.packDigest
    : undefined;
  const docs = hasOwn(record, 'docs') ? record.docs : undefined;
  const chunkers = hasOwn(record, 'chunkers') ? record.chunkers : undefined;
  if (
    version !== 1 ||
    typeof fileSha256 !== 'string' ||
    !SHA256_DIGEST_PATTERN.test(fileSha256) ||
    typeof packDigest !== 'string' ||
    !SHA256_DIGEST_PATTERN.test(packDigest) ||
    typeof docs !== 'number' ||
    !Number.isSafeInteger(docs) ||
    Object.is(docs, -0) ||
    docs < 0 ||
    !Array.isArray(chunkers) ||
    chunkers.length === 0 ||
    !chunkers.every(
      (item, index) =>
        hasOwn(chunkers, index) &&
        typeof item === 'string' &&
        item.trim().length > 0
    )
  ) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      'The code image pin is incomplete.'
    );
  }
  return {
    version: 1,
    fileSha256,
    packDigest,
    docs,
    chunkers: [...chunkers],
  };
}

async function writeAtomic(filePath: string, bytes: Uint8Array): Promise<void> {
  const temporary = `${filePath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(temporary, bytes, { flag: 'wx' });
    await rename(temporary, filePath);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}
