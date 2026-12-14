import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import path from 'node:path';

export const EXPORT_MANIFEST_VERSION = 'knolo-receipt-export-manifest-v1';
export const QUERY_VERSION = 'openclaw-knolo-query-v1';
export const QUERY_ID = /^qr_[a-f0-9]{24}$/;

const HEX_DIGEST = /^[a-f0-9]{64}$/;
const PREFIXED_DIGEST = /^sha256-[a-f0-9]{64}$/;
const decoder = new TextDecoder('utf-8', { fatal: true });

export async function readReceiptManifest(filePath) {
  const manifest = parseJson(
    await readRegularFile(filePath),
    'Receipt manifest'
  );
  if (!isObject(manifest) || manifest.version !== EXPORT_MANIFEST_VERSION) {
    throw new Error('Unsupported receipt export manifest version.');
  }
  if (
    !Array.isArray(manifest.entries) ||
    !Array.isArray(manifest.skipped) ||
    manifest.exportedCount !== manifest.entries.length ||
    manifest.skippedCount !== manifest.skipped.length ||
    typeof manifest.redactedCaller !== 'boolean'
  ) {
    throw new Error(
      'Receipt export manifest has invalid entries, counts, or redaction metadata.'
    );
  }
  if (manifest.entries.length === 0) {
    throw new Error('Receipt export manifest has no receipts to verify.');
  }

  const ids = new Set();
  for (const [index, entry] of manifest.entries.entries()) {
    if (
      !isObject(entry) ||
      typeof entry.receiptId !== 'string' ||
      !QUERY_ID.test(entry.receiptId) ||
      entry.file !== `${entry.receiptId}.receipt.json` ||
      entry.type !== QUERY_VERSION ||
      !matchesDigest(entry.bundleSha256, PREFIXED_DIGEST) ||
      !isObject(entry.pack) ||
      !matchesDigest(entry.pack.byteSha256, HEX_DIGEST) ||
      !matchesDigest(entry.pack.stateRoot, PREFIXED_DIGEST) ||
      (entry.pack.reference !== undefined &&
        (typeof entry.pack.reference !== 'string' || !entry.pack.reference)) ||
      typeof entry.principal !== 'string' ||
      !entry.principal ||
      entry.redactedCaller !== manifest.redactedCaller ||
      !nullableString(entry.createdAt) ||
      !nullableString(entry.imageId)
    ) {
      throw new Error(
        `Invalid receipt export manifest entry at index ${index}.`
      );
    }
    if (ids.has(entry.receiptId)) {
      throw new Error(`Duplicate receipt ID in manifest: ${entry.receiptId}.`);
    }
    ids.add(entry.receiptId);
  }
  return manifest;
}

export async function verifyReceiptManifest({
  manifest,
  directory,
  packs,
  verifyBundle,
}) {
  const results = [];
  let verifiedCount = 0;
  for (const entry of manifest.entries) {
    const identity = { receiptId: entry.receiptId, file: entry.file };
    try {
      const raw = await readRegularFile(path.join(directory, entry.file));
      const digest = createHash('sha256').update(raw).digest('hex');
      if (entry.bundleSha256 !== `sha256-${digest}`) {
        throw new Error('Receipt bundle bytes do not match the manifest hash.');
      }
      const bundle = parseJson(raw, 'Receipt bundle');
      checkEntryMetadata(entry, bundle);
      const pack = packs.find(
        (candidate) =>
          candidate.byteSha256 === entry.pack.byteSha256 &&
          (!entry.pack.reference ||
            !candidate.reference ||
            candidate.reference === entry.pack.reference)
      );
      if (!pack) {
        throw new Error(
          `No supplied --pack matches sha256:${entry.pack.byteSha256}${entry.pack.reference ? ` (${entry.pack.reference})` : ''}.`
        );
      }
      const report = verifyBundle(bundle, pack.bytes);
      results.push({ ...identity, ok: true, report });
      verifiedCount += 1;
    } catch (error) {
      results.push({
        ...identity,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  const failedCount = results.length - verifiedCount;
  return {
    action: 'verify-manifest',
    ok: failedCount === 0,
    verifiedCount,
    failedCount,
    skippedCount: manifest.skippedCount,
    results,
  };
}

function checkEntryMetadata(entry, bundle) {
  const record = bundle?.receipt;
  const pack = bundle?.pack;
  const fields = {
    receiptId: record?.receiptId,
    type: bundle?.type,
    createdAt: record?.createdAt ?? null,
    imageId: record?.imageId ?? null,
    principal: bundle?.principal,
    redactedCaller: bundle?.redacted?.caller === true,
  };
  for (const [field, value] of Object.entries(fields)) {
    if (entry[field] !== value) {
      throw new Error(
        `Receipt bundle ${field} does not match the manifest entry.`
      );
    }
  }
  for (const field of ['byteSha256', 'stateRoot', 'reference']) {
    if (entry.pack[field] !== pack?.[field]) {
      throw new Error(
        `Receipt bundle pack.${field} does not match the manifest entry.`
      );
    }
  }
}

async function readRegularFile(filePath) {
  const info = await lstat(filePath);
  if (!info.isFile()) {
    throw new Error(`Expected a regular file: ${path.basename(filePath)}.`);
  }
  const handle = await open(
    filePath,
    constants.O_RDONLY |
      (constants.O_NOFOLLOW ?? 0) |
      (constants.O_NONBLOCK ?? 0)
  );
  try {
    if (!(await handle.stat()).isFile()) {
      throw new Error(`Expected a regular file: ${path.basename(filePath)}.`);
    }
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}

function parseJson(bytes, label) {
  try {
    return JSON.parse(decoder.decode(bytes));
  } catch {
    throw new Error(`${label} is invalid UTF-8 JSON.`);
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function nullableString(value) {
  return value === null || typeof value === 'string';
}

function matchesDigest(value, expression) {
  return typeof value === 'string' && expression.test(value);
}
