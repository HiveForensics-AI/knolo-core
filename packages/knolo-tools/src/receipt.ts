import { createHash } from 'node:crypto';

import {
  verifyKnoloReceiptBundleV1,
  type KnoloReceiptBundleReportV1,
  type KnoloReceiptBundleV1,
} from '@knolo/core';

/**
 * Version tag of the portable answer object produced by {@link citeReceiptBundle}.
 * Mirrors `knolo receipt cite` in @knolo/cli so adapters can emit the same shape.
 */
export const KNOLO_VERIFIED_ANSWER_VERSION = 'knolo-verified-answer-v1';

/** A `knolo-verified-answer-v1` object: a verified bundle pinned to its pack. */
export type KnoloVerifiedAnswerV1 = {
  version: typeof KNOLO_VERIFIED_ANSWER_VERSION;
  bundleSha256: `sha256-${string}`;
  pack: {
    byteSha256: string;
    stateRoot: string;
    reference?: string;
  };
};

/** Result of verifying a bundle and citing it: the report plus the answer. */
export type KnoloReceiptBundleCitation = {
  report: KnoloReceiptBundleReportV1;
  answer: KnoloVerifiedAnswerV1;
};

function bytesOf(input: ArrayBufferLike | Uint8Array): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

function sha256Hex(input: Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Verify a portable receipt bundle against image bytes and produce a
 * `knolo-verified-answer-v1` object. Throws on any mismatch, exactly like
 * `verifyKnoloReceiptBundleV1`; nothing is returned unless the bundle verifies.
 *
 * @param bundle     Parsed `knolo-receipt-bundle-v1` object.
 * @param imageBytes The Knowledge Image V5 bytes the bundle pins.
 * @param rawBundle  The exact bytes of `bundle` as read from disk. Its SHA-256
 *                   becomes `answer.bundleSha256`; it must be the same JSON the
 *                   caller parsed, byte for byte.
 */
export function citeReceiptBundle(
  bundle: KnoloReceiptBundleV1,
  imageBytes: ArrayBufferLike | Uint8Array,
  rawBundle: ArrayBufferLike | Uint8Array
): KnoloReceiptBundleCitation {
  const report = verifyKnoloReceiptBundleV1(bundle, imageBytes);
  const answer = buildVerifiedAnswer(bundle, rawBundle);
  return { report, answer };
}

/**
 * Build the `knolo-verified-answer-v1` object for a bundle whose verification
 * has already succeeded. Pure: it does not re-verify, so only call it after
 * {@link citeReceiptBundle} or `verifyKnoloReceiptBundleV1` has returned ok.
 */
export function buildVerifiedAnswer(
  bundle: KnoloReceiptBundleV1,
  rawBundle: ArrayBufferLike | Uint8Array
): KnoloVerifiedAnswerV1 {
  if (!isRecord(bundle) || !isRecord(bundle.pack)) {
    throw new Error('Knolo receipt bundle must be an object with a pack.');
  }
  const reference = bundle.pack.reference;
  return {
    version: KNOLO_VERIFIED_ANSWER_VERSION,
    bundleSha256: `sha256-${sha256Hex(bytesOf(rawBundle))}`,
    pack: {
      byteSha256: bundle.pack.byteSha256,
      stateRoot: bundle.pack.stateRoot,
      ...(typeof reference === 'string' && reference.length > 0
        ? { reference }
        : {}),
    },
  };
}
