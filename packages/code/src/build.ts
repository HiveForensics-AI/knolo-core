import { createHash, randomBytes } from 'node:crypto';
import {
  lstat,
  mkdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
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
const SHA256_DIGEST = /^sha256-[0-9a-f]{64}$/u;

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
  const realRoot = await realpath(resolved);
  const directory = path.join(realRoot, '.knolo');
  const exists = await assertRealDirectory(directory, realRoot, true);
  if (!exists) {
    try {
      await mkdir(directory);
    } catch (error) {
      if (!isAlreadyExists(error)) throw error;
    }
    await assertRealDirectory(directory, realRoot, false);
  }
  const packPath = path.join(directory, PACK_NAME);
  const pinPath = path.join(directory, PIN_NAME);
  await assertRealFile(packPath, realRoot, true);
  await assertRealFile(pinPath, realRoot, true);
  await writeAtomic(packPath, bytes);
  await writeAtomic(
    pinPath,
    Buffer.from(`${JSON.stringify(pin, null, 2)}\n`, 'utf8')
  );
  return pin;
}

export async function loadCodeImage(root: string): Promise<LoadedCodeImage> {
  const resolved = path.resolve(root);
  let realRoot: string;
  try {
    realRoot = await realpath(resolved);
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
  const directory = path.join(realRoot, '.knolo');
  await assertRealDirectory(directory, realRoot, false);
  const packPath = path.join(directory, PACK_NAME);
  const pinPath = path.join(directory, PIN_NAME);
  await assertRealFile(packPath, realRoot, false);
  await assertRealFile(pinPath, realRoot, false);
  let packBytes: Buffer;
  let pinBytes: Buffer;
  try {
    [packBytes, pinBytes] = await Promise.all([
      readFile(packPath),
      readFile(pinPath),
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
  const pin = parsePin(pinBytes.toString('utf8'));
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

export function headingFor(chunk: CodeChunk): string {
  return `[${chunk.id}] ${chunk.kind} ${chunk.name} L${chunk.start}-L${chunk.end}`;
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
  const pin = value as Partial<CodePin>;
  if (
    pin.version !== 1 ||
    typeof pin.fileSha256 !== 'string' ||
    !SHA256_DIGEST.test(pin.fileSha256) ||
    typeof pin.packDigest !== 'string' ||
    !SHA256_DIGEST.test(pin.packDigest) ||
    typeof pin.docs !== 'number' ||
    !Number.isSafeInteger(pin.docs) ||
    pin.docs < 1 ||
    !Array.isArray(pin.chunkers) ||
    pin.chunkers.length === 0 ||
    !pin.chunkers.every(
      (entry) => typeof entry === 'string' && entry.length > 0
    )
  ) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      'The code image pin is incomplete.'
    );
  }
  return {
    version: 1,
    fileSha256: pin.fileSha256,
    packDigest: pin.packDigest,
    docs: pin.docs,
    chunkers: [...pin.chunkers],
  };
}

async function assertRealDirectory(
  directory: string,
  realRoot: string,
  allowMissing: boolean
): Promise<boolean> {
  let stat;
  try {
    stat = await lstat(directory);
  } catch (error) {
    if (isNotFound(error)) {
      if (allowMissing) return false;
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
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new CodeImageError(
      'CODE_PATH_ESCAPE',
      '.knolo must be a directory inside the workspace root.'
    );
  }
  const realDir = await realpath(directory);
  if (escapesRoot(path.relative(realRoot, realDir))) {
    throw new CodeImageError(
      'CODE_PATH_ESCAPE',
      '.knolo points outside the workspace root.'
    );
  }
  return true;
}

async function assertRealFile(
  filePath: string,
  realRoot: string,
  allowMissing: boolean
): Promise<void> {
  let stat;
  try {
    stat = await lstat(filePath);
  } catch (error) {
    if (isNotFound(error)) {
      if (allowMissing) return;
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
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new CodeImageError(
      'CODE_PATH_ESCAPE',
      'The code image artifact path must not use a symlink.'
    );
  }
  const realFile = await realpath(filePath);
  if (escapesRoot(path.relative(realRoot, realFile))) {
    throw new CodeImageError(
      'CODE_PATH_ESCAPE',
      'The code image artifact points outside the workspace root.'
    );
  }
}

function escapesRoot(relative: string): boolean {
  return (
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  );
}

async function writeAtomic(filePath: string, bytes: Uint8Array): Promise<void> {
  const temporary = `${filePath}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
  await writeFile(temporary, bytes, { flag: 'wx' });
  try {
    await rename(temporary, filePath);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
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

function isAlreadyExists(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'EEXIST'
  );
}
