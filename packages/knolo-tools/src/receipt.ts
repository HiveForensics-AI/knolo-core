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

const HEX_64 = /^[a-f0-9]{64}$/;
const STATE_ROOT = /^sha256-[a-f0-9]{64}$/;
const PACK_REF = /^[a-z0-9-]+\/[a-z0-9-]+@[^@\s]+$/;
const MAX_JSON_DEPTH = 64;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function bytesOf(input: ArrayBufferLike | Uint8Array): Uint8Array {
  if (input instanceof Uint8Array) return input;
  if (
    input instanceof ArrayBuffer ||
    (typeof SharedArrayBuffer !== 'undefined' &&
      input instanceof SharedArrayBuffer)
  ) {
    return new Uint8Array(input);
  }
  throw new Error('Raw receipt bundle must be a Uint8Array or ArrayBuffer.');
}

function sha256Hex(input: Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseRawBundle(rawBytes: Uint8Array): Record<string, unknown> {
  let text: string;
  try {
    text = utf8Decoder.decode(rawBytes);
  } catch {
    throw new Error('Raw receipt bundle is not valid UTF-8 JSON.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Raw receipt bundle is not valid UTF-8 JSON.');
  }
  if (!isRecord(parsed)) {
    throw new Error('Raw receipt bundle must decode to a JSON object.');
  }
  return parsed;
}

function sameJsonValue(left: unknown, right: unknown, depth = 0): boolean {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error('Raw receipt bundle exceeds maximum nesting depth.');
  }
  if (left === null || right === null) return left === right;
  if (typeof left !== 'object' || typeof right !== 'object') {
    return typeof left === typeof right && left === right;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right)) return false;
    if (left.length !== right.length) return false;
    for (let index = 0; index < left.length; index += 1) {
      if (!sameJsonValue(left[index], right[index], depth + 1)) return false;
    }
    return true;
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right).filter(
    (key) => right[key] !== undefined
  );
  if (leftKeys.length !== rightKeys.length) return false;
  for (const key of leftKeys) {
    if (
      !Object.prototype.hasOwnProperty.call(right, key) ||
      right[key] === undefined
    ) {
      return false;
    }
    if (!sameJsonValue(left[key], right[key], depth + 1)) return false;
  }
  return true;
}

/**
 * Verify a portable receipt bundle against image bytes and produce a
 * `knolo-verified-answer-v1` object. Throws on any mismatch, including when
 * `rawBundle` does not decode to the verified `bundle`; nothing is returned
 * unless both verification and raw-bytes binding succeed.
 *
 * @param bundle     Parsed `knolo-receipt-bundle-v1` object.
 * @param imageBytes The Knowledge Image V5 bytes the bundle pins.
 * @param rawBundle  The exact bytes of `bundle` as read from disk. Its SHA-256
 *                   becomes `answer.bundleSha256`; it must decode as UTF-8 JSON
 *                   matching `bundle`.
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

/** Half-open byte interval in one evidence object, not JS string offsets. */
export type KnoloCitationRange = {
  objectId: string;
  start: number;
  end: number;
};

/**
 * Cite only when each requested quote fits inside one recorded query excerpt.
 * This checks declared byte coverage, not the truth or meaning of a quote.
 * The caller must obtain the required ranges independently of the receipt.
 */
export function citeReceiptBundleForRanges(
  bundle: KnoloReceiptBundleV1,
  imageBytes: ArrayBufferLike | Uint8Array,
  rawBundle: ArrayBufferLike | Uint8Array,
  required: readonly KnoloCitationRange[]
): KnoloReceiptBundleCitation {
  if (!Array.isArray(required) || required.length === 0) {
    throw new Error('At least one citation range is required.');
  }
  const citation = citeReceiptBundle(bundle, imageBytes, rawBundle);
  if (citation.report.type !== 'openclaw-knolo-query-v1') {
    throw new Error('Citation ranges require a query receipt.');
  }
  // Core replay has checked each returned span against the authorized objects.
  const returned = bundle.receipt.returned as KnoloCitationRange[];
  for (const range of required) {
    if (
      !range ||
      typeof range.objectId !== 'string' ||
      !range.objectId ||
      !Number.isSafeInteger(range.start) ||
      !Number.isSafeInteger(range.end) ||
      range.start < 0 ||
      range.end <= range.start
    ) {
      throw new Error('Invalid citation range.');
    }
    if (
      !returned.some(
        (span) =>
          span.objectId === range.objectId &&
          span.start <= range.start &&
          span.end >= range.end
      )
    ) {
      throw new Error('Citation range is outside the recorded excerpts.');
    }
  }
  return citation;
}

/**
 * Build the `knolo-verified-answer-v1` object for a bundle whose verification
 * has already succeeded. Pure: it does not re-verify against the image, so
 * only call it after {@link citeReceiptBundle} or `verifyKnoloReceiptBundleV1`
 * has returned ok. Validates that `rawBundle` decodes as UTF-8 JSON matching
 * `bundle` before hashing its exact bytes into `bundleSha256`.
 */
export function buildVerifiedAnswer(
  bundle: KnoloReceiptBundleV1,
  rawBundle: ArrayBufferLike | Uint8Array
): KnoloVerifiedAnswerV1 {
  if (!isRecord(bundle) || !isRecord(bundle.pack)) {
    throw new Error('Knolo receipt bundle must be an object with a pack.');
  }
  const { byteSha256, stateRoot, reference } = bundle.pack;
  if (
    typeof byteSha256 !== 'string' ||
    !HEX_64.test(byteSha256) ||
    typeof stateRoot !== 'string' ||
    !STATE_ROOT.test(stateRoot)
  ) {
    throw new Error('Knolo receipt bundle pack pin is invalid.');
  }
  if (
    reference !== undefined &&
    (typeof reference !== 'string' || !PACK_REF.test(reference))
  ) {
    throw new Error('Knolo receipt bundle pack reference is invalid.');
  }
  const rawBytes = bytesOf(rawBundle);
  const parsedRaw = parseRawBundle(rawBytes);
  if (!sameJsonValue(parsedRaw, bundle)) {
    throw new Error('Raw receipt bundle bytes do not match the parsed bundle.');
  }
  return {
    version: KNOLO_VERIFIED_ANSWER_VERSION,
    bundleSha256: `sha256-${sha256Hex(rawBytes)}`,
    pack: {
      byteSha256,
      stateRoot,
      ...(reference !== undefined ? { reference } : {}),
    },
  };
}
