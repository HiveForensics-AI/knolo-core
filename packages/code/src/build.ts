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
      `The code image bytes do not match the pin. Expected ${pin.fileSha256}, got ${fileSha256}.`
    );
  }
  let pack: Pack;
  try {
    pack = mountBytes(packBytes);
  } catch (error) {
    const detail =
      error instanceof Error && error.message.trim()
        ? ` ${shownValue(error.message)}`
        : '';
    throw new CodeImageError(
      'CODE_PACK_INVALID',
      `The code image could not be mounted.${detail}`
    );
  }
  const actualPackDigest = packDigest(pack);
  if (actualPackDigest !== pin.packDigest) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      `The code image digest does not match the pin. Expected ${pin.packDigest}, got ${actualPackDigest}.`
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

const ANSI_ESCAPE = /\x1b\[[0-9;]*[A-Za-z]/g;

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isAccessibleObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || isArraySafe(value)) return false;
  try {
    Object.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (isArraySafe(value)) return 'array';
  return typeof value;
}

function shownValue(value: string): string {
  const cleaned = value
    .replace(ANSI_ESCAPE, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .trim();
  if (cleaned.length === 0) return '(unprintable)';
  return cleaned.length > 64 ? `${cleaned.slice(0, 64)}...` : cleaned;
}

function safeReadOwn(
  record: object,
  key: PropertyKey,
  message: string
): { present: boolean; value: unknown } {
  try {
    if (!Object.hasOwn(record, key)) {
      return { present: false, value: undefined };
    }
    return {
      present: true,
      value: (record as Record<PropertyKey, unknown>)[key],
    };
  } catch {
    throw new CodeImageError('CODE_PIN_MISMATCH', message);
  }
}

function safeArrayLength(value: unknown[], message: string): number {
  let len: unknown;
  try {
    len = value.length;
  } catch {
    throw new CodeImageError('CODE_PIN_MISMATCH', message);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new CodeImageError('CODE_PIN_MISMATCH', message);
  }
  return len;
}

function describeScalar(value: unknown): string {
  if (typeof value === 'number') {
    return Object.is(value, -0) ? '-0' : String(value);
  }
  if (typeof value === 'string') {
    return `"${shownValue(value)}"`;
  }
  if (typeof value === 'boolean') {
    return String(value);
  }
  return describeType(value);
}

function parsePin(text: string): CodePin {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const detail =
      error instanceof Error && error.message.trim()
        ? ` ${shownValue(error.message)}`
        : '';
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      `The code image pin is not JSON.${detail}`
    );
  }
  if (!isAccessibleObject(value)) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      `The code image pin is unreadable. Pin must be a JSON object, got ${describeType(value)}.`
    );
  }
  const record = value as Record<string, unknown>;
  const version = safeReadOwn(
    record,
    'version',
    'The code image pin is unreadable.'
  ).value;
  const fileSha256 = safeReadOwn(
    record,
    'fileSha256',
    'The code image pin is unreadable.'
  ).value;
  const packDigest = safeReadOwn(
    record,
    'packDigest',
    'The code image pin is unreadable.'
  ).value;
  const docs = safeReadOwn(
    record,
    'docs',
    'The code image pin is unreadable.'
  ).value;
  const chunkers = safeReadOwn(
    record,
    'chunkers',
    'The code image pin is unreadable.'
  ).value;
  if (version !== 1) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      `The code image pin is incomplete. version must be 1, got ${describeScalar(version)}.`
    );
  }
  if (typeof fileSha256 !== 'string') {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      `The code image pin is incomplete. fileSha256 must be a string, got ${describeType(fileSha256)}.`
    );
  }
  if (!SHA256_DIGEST_PATTERN.test(fileSha256)) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      'The code image pin is incomplete. fileSha256 must match "sha256-<64 lowercase hex>".'
    );
  }
  if (typeof packDigest !== 'string') {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      `The code image pin is incomplete. packDigest must be a string, got ${describeType(packDigest)}.`
    );
  }
  if (!SHA256_DIGEST_PATTERN.test(packDigest)) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      'The code image pin is incomplete. packDigest must match "sha256-<64 lowercase hex>".'
    );
  }
  if (
    typeof docs !== 'number' ||
    !Number.isSafeInteger(docs) ||
    Object.is(docs, -0) ||
    docs < 0
  ) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      `The code image pin is incomplete. docs must be a non-negative safe integer, got ${describeScalar(docs)}.`
    );
  }
  if (!isArraySafe(chunkers)) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      `The code image pin is incomplete. chunkers must be a non-empty array, got ${describeType(chunkers)}.`
    );
  }
  const chunkersLen = safeArrayLength(
    chunkers,
    'The code image pin is incomplete. chunkers could not be read.'
  );
  if (chunkersLen === 0) {
    throw new CodeImageError(
      'CODE_PIN_MISMATCH',
      'The code image pin is incomplete. chunkers must not be empty.'
    );
  }
  const validatedChunkers: string[] = [];
  for (let index = 0; index < chunkersLen; index += 1) {
    const entry = safeReadOwn(
      chunkers,
      index,
      `The code image pin is incomplete. chunkers[${index}] could not be read.`
    );
    if (!entry.present) {
      throw new CodeImageError(
        'CODE_PIN_MISMATCH',
        `The code image pin is incomplete. chunkers[${index}] is missing.`
      );
    }
    const item = entry.value;
    if (typeof item !== 'string') {
      throw new CodeImageError(
        'CODE_PIN_MISMATCH',
        `The code image pin is incomplete. chunkers[${index}] must be a string, got ${describeType(item)}.`
      );
    }
    if (item.trim().length === 0) {
      throw new CodeImageError(
        'CODE_PIN_MISMATCH',
        `The code image pin is incomplete. chunkers[${index}] must not be blank.`
      );
    }
    validatedChunkers.push(item);
  }
  return {
    version: 1,
    fileSha256,
    packDigest,
    docs,
    chunkers: validatedChunkers,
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
