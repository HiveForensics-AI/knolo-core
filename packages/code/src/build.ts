import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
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
  const resolved = path.resolve(root);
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
  const resolved = path.resolve(root);
  const directory = path.join(resolved, '.knolo');
  let packBytes: Buffer;
  let pinBytes: Buffer;
  try {
    [packBytes, pinBytes] = await Promise.all([
      readFile(path.join(directory, PACK_NAME)),
      readFile(path.join(directory, PIN_NAME)),
    ]);
  } catch (error) {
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
  return { root: resolved, pack, pin, chunksByHeading: new Map() };
}

export function headingFor(chunk: CodeChunk): string {
  return `[${chunk.id}] ${chunk.kind} ${chunk.name} L${chunk.start}-L${chunk.end}`;
}

// The V4 builder preserves the scanner's order and one block per chunk.
// Compare the indexed fields directly, without building another search index.
export async function isCodeImageStale({
  root,
  pack,
}: LoadedCodeImage): Promise<boolean> {
  let chunks: CodeChunk[];
  try {
    chunks = await scanWorkspace(root);
  } catch (error) {
    if (error instanceof CodeImageError && error.code === 'CODE_NO_SOURCES') {
      return true;
    }
    throw error;
  }
  return (
    chunks.length !== pack.blocks.length ||
    chunks.some(
      (chunk, i) =>
        chunk.path !== pack.docIds?.[i] ||
        chunk.kind !== pack.namespaces?.[i] ||
        chunk.text !== pack.blocks[i] ||
        headingFor(chunk) !== pack.headings?.[i]
    )
  );
}

export function sha256(bytes: Uint8Array): string {
  return `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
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
  const version = Object.hasOwn(record, 'version') ? record.version : undefined;
  const fileSha256 = Object.hasOwn(record, 'fileSha256')
    ? record.fileSha256
    : undefined;
  const packDigest = Object.hasOwn(record, 'packDigest')
    ? record.packDigest
    : undefined;
  const docs = Object.hasOwn(record, 'docs') ? record.docs : undefined;
  const chunkers = Object.hasOwn(record, 'chunkers')
    ? record.chunkers
    : undefined;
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
        Object.hasOwn(chunkers, index) &&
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
