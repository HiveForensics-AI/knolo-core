import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { endpointPath } from './paths.js';

const SHA256 = /^[0-9a-f]{64}$/;
const ID = /^sha256-[0-9a-f]{64}$/;
const UTF8 = new TextDecoder('utf-8', { fatal: true });

function assertStoreDir(store: string): string {
  if (typeof store !== 'string' || !store.trim() || store.includes('\0')) {
    throw new Error('Malformed V5 exchange store path.');
  }
  return store;
}

function assertValidHttpsEndpointUrl(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    /[\x00-\x1f\x7f\s]/u.test(value)
  ) {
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
    parsed.hostname.length === 0 ||
    parsed.username.length > 0 ||
    parsed.password.length > 0 ||
    parsed.search.length > 0 ||
    parsed.hash.length > 0
  ) {
    throw new Error('V5 exchange endpoint url must be https.');
  }
  return value.replace(/\/+$/u, '');
}

export function blobPath(store: string, sha256: string): string {
  assertStoreDir(store);
  if (typeof sha256 !== 'string' || !SHA256.test(sha256))
    throw new Error('Malformed V5 exchange sha256.');
  return path.join(store, 'blobs', `${sha256}.knolo`);
}

export function offerPath(store: string, offerId: string): string {
  assertStoreDir(store);
  if (typeof offerId !== 'string' || !ID.test(offerId))
    throw new Error('Malformed V5 exchange offer id.');
  return path.join(store, 'offers', `${offerId}.cbor`);
}

export function decisionPath(store: string, decisionId: string): string {
  assertStoreDir(store);
  if (typeof decisionId !== 'string' || !ID.test(decisionId))
    throw new Error('Malformed V5 exchange decision id.');
  return path.join(store, 'decisions', `${decisionId}.cbor`);
}

export function servedPath(store: string, decisionId: string): string {
  assertStoreDir(store);
  if (typeof decisionId !== 'string' || !ID.test(decisionId))
    throw new Error('Malformed V5 exchange decision id.');
  return path.join(store, 'served', `${decisionId}`);
}

export async function writeBytesAtomic(
  filePath: string,
  bytes: Uint8Array
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(temp, bytes);
    await renameWithRetry(temp, filePath);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

async function renameWithRetry(from: string, to: string): Promise<void> {
  const maxAttempts = process.platform === 'win32' ? 6 : 1;
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? (error as { code?: unknown }).code
          : undefined;
      if (
        attempt < maxAttempts &&
        (code === 'EPERM' || code === 'EACCES' || code === 'EBUSY')
      ) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 10));
        continue;
      }
      throw error;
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
  assertStoreDir(store);
  const normalized = assertValidHttpsEndpointUrl(url);
  await writeBytesAtomic(
    endpointPath(store),
    new TextEncoder().encode(`${JSON.stringify({ url: normalized })}\n`)
  );
}

export async function readEndpoint(store: string): Promise<string> {
  assertStoreDir(store);
  const text = UTF8.decode(await readFile(endpointPath(store))).replace(
    /^\uFEFF/,
    ''
  );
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
  return assertValidHttpsEndpointUrl((parsed as { url: string }).url);
}
