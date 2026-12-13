import { randomBytes } from 'node:crypto';
import {
  lstat,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import * as path from 'node:path';
import { endpointPath } from './paths.js';

const SHA256 = /^[0-9a-f]{64}$/;
const ID = /^sha256-[0-9a-f]{64}$/;
const WIN32_RENAME_RETRIES = 5;
const WIN32_RM_RETRIES = 3;

let tempSequence = 0;

export function blobPath(store: string, sha256: string): string {
  if (!SHA256.test(sha256)) throw new Error('Malformed V5 exchange sha256.');
  return path.join(store, 'blobs', `${sha256}.knolo`);
}

export function offerPath(store: string, offerId: string): string {
  if (!ID.test(offerId)) throw new Error('Malformed V5 exchange offer id.');
  return path.join(store, 'offers', `${offerId}.cbor`);
}

export function decisionPath(store: string, decisionId: string): string {
  if (!ID.test(decisionId))
    throw new Error('Malformed V5 exchange decision id.');
  return path.join(store, 'decisions', `${decisionId}.cbor`);
}

export function servedPath(store: string, decisionId: string): string {
  if (!ID.test(decisionId))
    throw new Error('Malformed V5 exchange decision id.');
  return path.join(store, 'served', `${decisionId}`);
}

export async function writeBytesAtomic(
  filePath: string,
  bytes: Uint8Array
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  tempSequence = (tempSequence + 1) >>> 0;
  const temp = `${filePath}.${process.pid}.${tempSequence}.${randomBytes(8).toString('hex')}.tmp`;
  let created = false;
  try {
    await writeFile(temp, bytes, { flag: 'wx' });
    created = true;
    await renameAtomic(temp, filePath);
  } catch (error) {
    if (created || errorCode(error) !== 'EEXIST') {
      await rmTempQuietly(temp);
    }
    throw error;
  }
}

function errorCode(error: unknown): string | undefined {
  return error && typeof error === 'object' && 'code' in error
    ? (error as { code?: string }).code
    : undefined;
}

async function rmTempQuietly(filePath: string): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rm(filePath, { force: true });
      return;
    } catch (error) {
      const code = errorCode(error);
      if (code === 'ENOENT') return;
      const retryable =
        process.platform === 'win32' &&
        (code === 'EPERM' || code === 'EACCES' || code === 'EBUSY');
      if (!retryable || attempt >= WIN32_RM_RETRIES) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 10));
    }
  }
}

async function renameAtomic(source: string, target: string): Promise<void> {
  let attempt = 0;
  for (;;) {
    try {
      await rename(source, target);
      return;
    } catch (error) {
      const code = errorCode(error);
      const retryable =
        process.platform === 'win32' &&
        (code === 'EPERM' || code === 'EACCES' || code === 'EBUSY');
      if (!retryable || attempt >= WIN32_RENAME_RETRIES) {
        throw error;
      }
      const targetIsDir = await lstat(target)
        .then((info) => info.isDirectory())
        .catch(() => false);
      if (targetIsDir) {
        throw error;
      }
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, attempt * 10));
    }
  }
}

export async function readOfferFile(
  store: string,
  offerId: string
): Promise<Uint8Array> {
  return new Uint8Array(await readFile(offerPath(store, offerId)));
}

export async function readBlobFile(
  store: string,
  sha256: string
): Promise<Uint8Array> {
  return new Uint8Array(await readFile(blobPath(store, sha256)));
}

export async function writeEndpoint(store: string, url: string): Promise<void> {
  const normalized = normalizeEndpointUrl(url);
  await writeBytesAtomic(
    endpointPath(store),
    new TextEncoder().encode(`${JSON.stringify({ url: normalized })}\n`)
  );
}

export async function readEndpoint(store: string): Promise<string> {
  const parsed = JSON.parse(
    (await readFile(endpointPath(store), 'utf8')).replace(/^\uFEFF/, '')
  ) as unknown;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    !Object.prototype.hasOwnProperty.call(parsed, 'url') ||
    typeof (parsed as { url?: unknown }).url !== 'string'
  ) {
    throw new Error('V5 exchange endpoint file is malformed.');
  }
  return normalizeEndpointUrl((parsed as { url: string }).url);
}

function normalizeEndpointUrl(value: string): string {
  if (value !== value.trim() || /[\x00-\x1f\x7f]/.test(value)) {
    throw new Error('V5 exchange endpoint url must be https.');
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('V5 exchange endpoint url must be https.');
  }
  if (
    parsed.protocol !== 'https:' ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    value.includes('?') ||
    value.includes('#')
  ) {
    throw new Error('V5 exchange endpoint url must be https.');
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
}
