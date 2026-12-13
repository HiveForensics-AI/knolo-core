import { createHash } from 'node:crypto';

import {
  KNOLO_MCP_EVIDENCE_RECEIPT_VERSION,
  KNOLO_RECEIPT_BUNDLE_VERSION,
  OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION,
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
const PACK_REF = /^[a-z0-9-]+\/[a-z0-9-]+@[^\s@\u0000-\u001f\u007f]+$/;
const ALLOWED_PACK_KEYS = new Set(['byteSha256', 'stateRoot', 'reference']);
const ALLOWED_BUNDLE_TYPES = new Set<string>([
  OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION,
  KNOLO_MCP_EVIDENCE_RECEIPT_VERSION,
]);
const MAX_JSON_DEPTH = 64;
const MAX_RAW_BUNDLE_BYTES = 16 * 1024 * 1024;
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isHexDigit(code: number): boolean {
  return (
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x41 && code <= 0x46) ||
    (code >= 0x61 && code <= 0x66)
  );
}

/**
 * Single-pass RFC-8259 JSON structural check that runs before `JSON.parse`.
 * Enforces {@link MAX_JSON_DEPTH} without risking a parser stack overflow and
 * rejects duplicate object keys (including Unicode escape aliases).
 */
function assertStrictUniqueJson(text: string): void {
  const length = text.length;
  let pos = 0;

  const invalid = (): never => {
    throw new Error('Raw receipt bundle is not valid UTF-8 JSON.');
  };

  const skipWs = (): void => {
    while (pos < length) {
      const code = text.charCodeAt(pos);
      if (code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d) {
        pos += 1;
      } else {
        break;
      }
    }
  };

  const scanString = (decode: boolean): string => {
    if (text.charCodeAt(pos) !== 0x22) invalid();
    const start = pos;
    pos += 1;
    let hasEscape = false;
    while (pos < length) {
      const code = text.charCodeAt(pos);
      if (code === 0x22) {
        const end = pos;
        pos += 1;
        if (!decode) return '';
        return hasEscape
          ? (JSON.parse(text.slice(start, end + 1)) as string)
          : text.slice(start + 1, end);
      }
      if (code < 0x20) invalid();
      if (code === 0x5c) {
        hasEscape = true;
        pos += 1;
        if (pos >= length) invalid();
        const esc = text.charCodeAt(pos);
        if (
          esc === 0x22 ||
          esc === 0x5c ||
          esc === 0x2f ||
          esc === 0x62 ||
          esc === 0x66 ||
          esc === 0x6e ||
          esc === 0x72 ||
          esc === 0x74
        ) {
          pos += 1;
        } else if (esc === 0x75) {
          if (pos + 4 >= length) invalid();
          for (let offset = 1; offset <= 4; offset += 1) {
            if (!isHexDigit(text.charCodeAt(pos + offset))) invalid();
          }
          pos += 5;
        } else {
          invalid();
        }
      } else {
        pos += 1;
      }
    }
    return invalid();
  };

  const scanNumber = (): void => {
    if (text.charCodeAt(pos) === 0x2d) pos += 1;
    if (pos >= length) invalid();
    const first = text.charCodeAt(pos);
    if (first === 0x30) {
      pos += 1;
      if (pos < length) {
        const next = text.charCodeAt(pos);
        if (next >= 0x30 && next <= 0x39) invalid();
      }
    } else if (first >= 0x31 && first <= 0x39) {
      pos += 1;
      while (pos < length) {
        const code = text.charCodeAt(pos);
        if (code >= 0x30 && code <= 0x39) pos += 1;
        else break;
      }
    } else {
      invalid();
    }
    if (pos < length && text.charCodeAt(pos) === 0x2e) {
      pos += 1;
      if (pos >= length) invalid();
      const fracFirst = text.charCodeAt(pos);
      if (fracFirst < 0x30 || fracFirst > 0x39) invalid();
      pos += 1;
      while (pos < length) {
        const code = text.charCodeAt(pos);
        if (code >= 0x30 && code <= 0x39) pos += 1;
        else break;
      }
    }
    if (pos < length) {
      const exp = text.charCodeAt(pos);
      if (exp === 0x65 || exp === 0x45) {
        pos += 1;
        if (pos < length) {
          const sign = text.charCodeAt(pos);
          if (sign === 0x2b || sign === 0x2d) pos += 1;
        }
        if (pos >= length) invalid();
        const expFirst = text.charCodeAt(pos);
        if (expFirst < 0x30 || expFirst > 0x39) invalid();
        pos += 1;
        while (pos < length) {
          const code = text.charCodeAt(pos);
          if (code >= 0x30 && code <= 0x39) pos += 1;
          else break;
        }
      }
    }
  };

  const scanLiteral = (literal: string): void => {
    if (!text.startsWith(literal, pos)) invalid();
    pos += literal.length;
  };

  const scanValue = (depth: number): void => {
    if (depth > MAX_JSON_DEPTH) {
      throw new Error('Raw receipt bundle exceeds maximum nesting depth.');
    }
    skipWs();
    if (pos >= length) invalid();
    const code = text.charCodeAt(pos);
    if (code === 0x7b) {
      scanObject(depth);
    } else if (code === 0x5b) {
      scanArray(depth);
    } else if (code === 0x22) {
      scanString(false);
    } else if (code === 0x74) {
      scanLiteral('true');
    } else if (code === 0x66) {
      scanLiteral('false');
    } else if (code === 0x6e) {
      scanLiteral('null');
    } else if (code === 0x2d || (code >= 0x30 && code <= 0x39)) {
      scanNumber();
    } else {
      invalid();
    }
  };

  const scanObject = (depth: number): void => {
    pos += 1; // '{'
    skipWs();
    if (pos < length && text.charCodeAt(pos) === 0x7d) {
      pos += 1;
      return;
    }
    const keys = new Set<string>();
    while (true) {
      skipWs();
      if (pos >= length || text.charCodeAt(pos) !== 0x22) invalid();
      const key = scanString(true);
      if (keys.has(key)) {
        throw new Error('Raw receipt bundle contains duplicate JSON keys.');
      }
      keys.add(key);
      skipWs();
      if (pos >= length || text.charCodeAt(pos) !== 0x3a) invalid();
      pos += 1; // ':'
      scanValue(depth + 1);
      skipWs();
      if (pos >= length) invalid();
      const sep = text.charCodeAt(pos);
      if (sep === 0x2c) {
        pos += 1;
      } else if (sep === 0x7d) {
        pos += 1;
        return;
      } else {
        invalid();
      }
    }
  };

  const scanArray = (depth: number): void => {
    pos += 1; // '['
    skipWs();
    if (pos < length && text.charCodeAt(pos) === 0x5d) {
      pos += 1;
      return;
    }
    while (true) {
      scanValue(depth + 1);
      skipWs();
      if (pos >= length) invalid();
      const sep = text.charCodeAt(pos);
      if (sep === 0x2c) {
        pos += 1;
      } else if (sep === 0x5d) {
        pos += 1;
        return;
      } else {
        invalid();
      }
    }
  };

  scanValue(0);
  skipWs();
  if (pos !== length) invalid();
}

function parseRawBundle(rawBytes: Uint8Array): Record<string, unknown> {
  if (rawBytes.byteLength > MAX_RAW_BUNDLE_BYTES) {
    throw new Error('Raw receipt bundle exceeds maximum byte size.');
  }
  let text: string;
  try {
    text = utf8Decoder.decode(rawBytes);
  } catch {
    throw new Error('Raw receipt bundle is not valid UTF-8 JSON.');
  }
  assertStrictUniqueJson(text);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Raw receipt bundle is not valid UTF-8 JSON.');
  }
  if (!isPlainRecord(parsed)) {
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
  if (!isPlainRecord(left) || !isPlainRecord(right)) return false;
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

/**
 * Build the `knolo-verified-answer-v1` object for a bundle whose verification
 * has already succeeded. Pure: it does not re-verify against the image, so
 * only call it after {@link citeReceiptBundle} or `verifyKnoloReceiptBundleV1`
 * has returned ok. Validates that `rawBundle` decodes as strict unique-key
 * UTF-8 JSON matching `bundle` before hashing its exact bytes into
 * `bundleSha256`.
 */
export function buildVerifiedAnswer(
  bundle: KnoloReceiptBundleV1,
  rawBundle: ArrayBufferLike | Uint8Array
): KnoloVerifiedAnswerV1 {
  if (!isPlainRecord(bundle) || !isPlainRecord(bundle.pack)) {
    throw new Error('Knolo receipt bundle must be an object with a pack.');
  }
  if (bundle.version !== KNOLO_RECEIPT_BUNDLE_VERSION) {
    throw new Error('Knolo receipt bundle version is unsupported.');
  }
  if (
    typeof bundle.type !== 'string' ||
    !ALLOWED_BUNDLE_TYPES.has(bundle.type)
  ) {
    throw new Error('Knolo receipt bundle type is unsupported.');
  }
  if (!isPlainRecord(bundle.receipt)) {
    throw new Error('Knolo receipt bundle receipt must be an object.');
  }
  const packRecord = bundle.pack as Record<string, unknown>;
  for (const key of Object.keys(packRecord)) {
    if (packRecord[key] !== undefined && !ALLOWED_PACK_KEYS.has(key)) {
      throw new Error(`Knolo receipt bundle pack has unknown field ${key}.`);
    }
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
