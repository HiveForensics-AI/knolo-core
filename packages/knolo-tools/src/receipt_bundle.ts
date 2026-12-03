import { createHash } from 'node:crypto';
import { verifyKnoloReceiptBundleV1 } from '@knolo/core';
import type { KnoloReceiptBundleReportV1 } from '@knolo/core';

export const KNOLO_VERIFIED_ANSWER_VERSION = 'knolo-verified-answer-v1';

export type KnoloVerifiedAnswerV1 = {
  version: typeof KNOLO_VERIFIED_ANSWER_VERSION;
  bundleSha256: string;
  pack: {
    byteSha256: string;
    stateRoot: string;
    reference?: string;
  };
};

/**
 * Check a knolo-receipt-bundle-v1 value against image bytes.
 * This calls verifyKnoloReceiptBundleV1. It does not read a path,
 * contact a registry, or decide that a claim is true.
 */
export function verifyKnoloReceiptBundle(
  bundle: unknown,
  image: ArrayBufferLike | Uint8Array
): KnoloReceiptBundleReportV1 {
  return verifyKnoloReceiptBundleV1(bundle, image);
}

/**
 * Check bundle file bytes, then return a knolo-verified-answer-v1 object.
 * bundleSha256 covers those bytes. The object does not cover an answer sentence.
 * A failed check throws and returns no object.
 */
export function citeKnoloReceiptBundle(
  bundleBytes: ArrayBufferLike | Uint8Array,
  image: ArrayBufferLike | Uint8Array
): KnoloVerifiedAnswerV1 {
  const bytes = asBytes(bundleBytes);
  let bundle: unknown;
  try {
    bundle = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error('Receipt bundle is invalid JSON.');
  }
  verifyKnoloReceiptBundleV1(bundle, image);
  return {
    version: KNOLO_VERIFIED_ANSWER_VERSION,
    bundleSha256: `sha256-${sha256(bytes)}`,
    pack: packPin(bundle),
  };
}

function packPin(bundle: unknown): KnoloVerifiedAnswerV1['pack'] {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    throw new Error('Receipt bundle must be a JSON object.');
  }
  const pack = (bundle as { pack?: unknown }).pack;
  if (!pack || typeof pack !== 'object' || Array.isArray(pack)) {
    throw new Error('Receipt bundle is missing the pack pin.');
  }
  const record = pack as Record<string, unknown>;
  const byteSha256 = record.byteSha256;
  const stateRoot = record.stateRoot;
  const reference = record.reference;
  if (typeof byteSha256 !== 'string' || typeof stateRoot !== 'string') {
    throw new Error('Receipt bundle is missing the pack pin.');
  }
  return {
    byteSha256,
    stateRoot,
    ...(typeof reference === 'string' && reference.length > 0
      ? { reference }
      : {}),
  };
}

function asBytes(input: ArrayBufferLike | Uint8Array): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
