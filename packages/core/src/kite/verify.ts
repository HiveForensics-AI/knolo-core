import { parseKiteCertificate, sameCertificate } from './certificate.js';
import { KiteError } from './errors.js';
import {
  createKiteSession,
  evaluateKiteSession,
  type KiteSession,
} from './session.js';
import type { KiteCertificate } from './types.js';

export type KiteVerification =
  | { ok: true; invarianceRoot: string; verdict: KiteCertificate['verdict'] }
  | { ok: false; code: string; message: string };

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isValidBinaryImage(value: unknown): value is Uint8Array | ArrayBuffer {
  if (!value || typeof value !== 'object') return false;
  if (TYPED_ARRAY_TO_STRING_TAG && TYPED_ARRAY_BUFFER) {
    try {
      if (TYPED_ARRAY_TO_STRING_TAG.call(value) === 'Uint8Array') {
        const buffer = TYPED_ARRAY_BUFFER.call(value);
        new Uint8Array(buffer, 0, 0);
        return true;
      }
    } catch {
      // Not a valid non-detached Uint8Array.
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      new Uint8Array(value as ArrayBuffer, 0, 0);
      return true;
    } catch {
      // Not a valid non-detached ArrayBuffer.
    }
  }
  return false;
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

export async function verifyKiteCertificate(input: {
  image: Uint8Array | ArrayBuffer;
  graph?: unknown;
  contract: unknown;
  rules: unknown;
  completeness?: unknown;
  changes?: unknown;
  bounds?: unknown;
  question?: string;
  asOf?: string | null;
  certificate: unknown;
}): Promise<KiteVerification> {
  try {
    if (!isPlainRecord(input)) {
      return {
        ok: false,
        code: 'KITE_CERTIFICATE_MISMATCH',
        message: 'Verification input must be an object.',
      };
    }
    const record = input;
    const question = ownField(record, 'question');
    if (question !== undefined && typeof question !== 'string') {
      return {
        ok: false,
        code: 'KITE_CONTRACT_INVALID',
        message: 'Question must be a string.',
      };
    }
    const image = ownField(record, 'image');
    if (!isValidBinaryImage(image)) {
      return {
        ok: false,
        code: 'KITE_IMAGE_INVALID',
        message: 'Image must be a Uint8Array or ArrayBuffer.',
      };
    }
    const claimed = parseKiteCertificate(ownField(record, 'certificate'));
    const session: KiteSession = createKiteSession({
      image,
      graph: ownField(record, 'graph'),
      contract: ownField(record, 'contract'),
      rules: ownField(record, 'rules'),
      completeness: ownField(record, 'completeness'),
      changes: ownField(record, 'changes'),
      bounds: ownField(record, 'bounds'),
    });
    const fresh = await evaluateKiteSession(session, {
      question,
      asOf: ownField(record, 'asOf') as string | null | undefined,
    });
    if (!fresh.certificate) {
      return {
        ok: false,
        code: 'KITE_CERTIFICATE_MISMATCH',
        message: 'An unfinished search is not a certificate.',
      };
    }
    if (!sameCertificate(fresh.certificate, claimed)) {
      return {
        ok: false,
        code: 'KITE_CERTIFICATE_MISMATCH',
        message: 'Certificate does not match a fresh derivation.',
      };
    }
    return {
      ok: true,
      invarianceRoot: fresh.certificate.invarianceRoot,
      verdict: fresh.certificate.verdict,
    };
  } catch (error) {
    if (error instanceof KiteError) {
      return { ok: false, code: error.code, message: error.message };
    }
    return {
      ok: false,
      code: 'KITE_CERTIFICATE_MISMATCH',
      message:
        error instanceof Error
          ? error.message
          : 'Certificate verification failed.',
    };
  }
}
