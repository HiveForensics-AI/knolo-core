import { randomUUID } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import {
  lstat,
  mkdir,
  open,
  readFile,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises';
import * as path from 'node:path';
import { KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 } from '@knolo/core';
import { endpointPath } from './paths.js';

const SHA256 = /^[0-9a-f]{64}$/;
const ID = /^sha256-[0-9a-f]{64}$/;
const MAX_ENDPOINT_BYTES = 64 * 1024;
const READ_CHUNK_BYTES = 65_536;
const OPEN_NONBLOCK_RDONLY =
  fsConstants.O_RDONLY |
  (fsConstants.O_NONBLOCK ?? 0) |
  (fsConstants.O_NOFOLLOW ?? 0);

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
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

function isUint8ArrayValue(value: unknown): boolean {
  if (!ArrayBuffer.isView(value)) return false;
  if (!TYPED_ARRAY_TAG) return value instanceof Uint8Array;
  try {
    return TYPED_ARRAY_TAG.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function copyUint8Array(value: unknown): Uint8Array | null {
  if (!isUint8ArrayValue(value)) return null;
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (ARRAY_BUFFER_DETACHED) {
      try {
        if (ARRAY_BUFFER_DETACHED.call(buffer) === true) return null;
      } catch {
        // SharedArrayBuffer does not expose ArrayBuffer.prototype.detached.
      }
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (TYPED_ARRAY_BYTE_OFFSET.call(value) as number)
      : (value as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (TYPED_ARRAY_BYTE_LENGTH.call(value) as number)
      : (value as Uint8Array).byteLength;
    return new Uint8Array(buffer, byteOffset, byteLength).slice();
  } catch {
    return null;
  }
}

function assertStorePath(store: string): string {
  if (typeof store !== 'string' || !store.trim() || store.includes('\0')) {
    throw new Error('V5 exchange store must be a non-empty string.');
  }
  return store;
}

export function blobPath(store: string, sha256: string): string {
  assertStorePath(store);
  if (typeof sha256 !== 'string' || !SHA256.test(sha256))
    throw new Error('Malformed V5 exchange sha256.');
  return path.join(store, 'blobs', `${sha256}.knolo`);
}

export function offerPath(store: string, offerId: string): string {
  assertStorePath(store);
  if (typeof offerId !== 'string' || !ID.test(offerId))
    throw new Error('Malformed V5 exchange offer id.');
  return path.join(store, 'offers', `${offerId}.cbor`);
}

export function decisionPath(store: string, decisionId: string): string {
  assertStorePath(store);
  if (typeof decisionId !== 'string' || !ID.test(decisionId))
    throw new Error('Malformed V5 exchange decision id.');
  return path.join(store, 'decisions', `${decisionId}.cbor`);
}

export function servedPath(store: string, decisionId: string): string {
  assertStorePath(store);
  if (typeof decisionId !== 'string' || !ID.test(decisionId))
    throw new Error('Malformed V5 exchange decision id.');
  return path.join(store, 'served', `${decisionId}`);
}

const WIN32_RENAME_RETRIES = 5;
const WIN32_RENAME_RETRY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);

async function renameAtomic(temp: string, filePath: string): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(temp, filePath);
      return;
    } catch (error) {
      const code =
        error && typeof error === 'object'
          ? (error as NodeJS.ErrnoException).code
          : undefined;
      if (
        process.platform !== 'win32' ||
        attempt >= WIN32_RENAME_RETRIES ||
        !code ||
        !WIN32_RENAME_RETRY_CODES.has(code)
      ) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 10 * (attempt + 1)));
    }
  }
}

export async function writeBytesAtomic(
  filePath: string,
  bytes: Uint8Array
): Promise<void> {
  if (
    typeof filePath !== 'string' ||
    !filePath.trim() ||
    filePath.includes('\0')
  ) {
    throw new Error('V5 exchange file path must be a non-empty string.');
  }
  const copiedBytes = copyUint8Array(bytes);
  if (!copiedBytes) {
    throw new TypeError('V5 exchange bytes must be a Uint8Array.');
  }
  await mkdir(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, copiedBytes);
    await renameAtomic(temp, filePath);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

export async function readOfferFile(
  store: string,
  offerId: string
): Promise<Uint8Array> {
  return readBoundedRegularFile(
    offerPath(store, offerId),
    KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
    'V5 exchange offer exceeds wire size limit.',
    'V5 exchange offer must be a regular file.'
  );
}

export async function readBlobFile(
  store: string,
  sha256: string
): Promise<Uint8Array> {
  return new Uint8Array(await readFile(blobPath(store, sha256)));
}

export async function writeEndpoint(store: string, url: string): Promise<void> {
  const normalized = assertValidEndpointUrl(url);
  await writeBytesAtomic(
    endpointPath(store),
    new TextEncoder().encode(`${JSON.stringify({ url: normalized })}\n`)
  );
}

export async function readEndpoint(store: string): Promise<string> {
  const bytes = await readBoundedRegularFile(
    endpointPath(store),
    MAX_ENDPOINT_BYTES,
    'V5 exchange endpoint file exceeds size limit.',
    'V5 exchange endpoint file must be a regular file.'
  );
  const text = new TextDecoder('utf-8', { fatal: true })
    .decode(bytes)
    .replace(/^\uFEFF/, '');
  const parsed = JSON.parse(text) as unknown;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    !Object.prototype.hasOwnProperty.call(parsed, 'url') ||
    typeof (parsed as { url?: unknown }).url !== 'string'
  ) {
    throw new Error('V5 exchange endpoint file is malformed.');
  }
  return assertValidEndpointUrl((parsed as { url: string }).url);
}

function assertValidEndpointUrl(url: unknown): string {
  if (
    typeof url !== 'string' ||
    url !== url.trim() ||
    /[\x00-\x1f\x7f]/.test(url)
  ) {
    throw new Error('V5 exchange endpoint url must be https.');
  }
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error('V5 exchange endpoint url must be https.');
  }
  if (
    parsedUrl.protocol !== 'https:' ||
    !parsedUrl.hostname ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.search ||
    parsedUrl.hash
  ) {
    throw new Error('V5 exchange endpoint url must be https.');
  }
  return url.replace(/\/+$/, '');
}

async function readBoundedRegularFile(
  filePath: string,
  maxBytes: number,
  tooLargeMessage: string,
  notFileMessage: string
): Promise<Uint8Array> {
  const linkInfo = await lstat(filePath);
  if (linkInfo.isSymbolicLink() || !linkInfo.isFile()) {
    throw new Error(notFileMessage);
  }
  if (linkInfo.size > maxBytes) throw new Error(tooLargeMessage);
  let handle;
  try {
    handle = await open(filePath, OPEN_NONBLOCK_RDONLY);
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? (error as { code?: string }).code
        : undefined;
    if (code === 'ELOOP' || code === 'EISDIR') throw new Error(notFileMessage);
    throw error;
  }
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new Error(notFileMessage);
    if (
      linkInfo.ino !== 0 &&
      info.ino !== 0 &&
      (info.dev !== linkInfo.dev || info.ino !== linkInfo.ino)
    ) {
      throw new Error(notFileMessage);
    }
    if (info.size > maxBytes) throw new Error(tooLargeMessage);
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const want = Math.min(READ_CHUNK_BYTES, maxBytes - total + 1);
      const chunk = Buffer.allocUnsafe(want);
      const { bytesRead } = await handle.read(chunk, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) throw new Error(tooLargeMessage);
      chunks.push(
        bytesRead === want
          ? new Uint8Array(chunk.buffer, chunk.byteOffset, bytesRead)
          : new Uint8Array(chunk.subarray(0, bytesRead))
      );
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of chunks) {
      out.set(part, offset);
      offset += part.byteLength;
    }
    return out;
  } finally {
    await handle.close();
  }
}
