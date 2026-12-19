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

const hasOwn = Object.prototype.hasOwnProperty;
const reflectApply = Reflect.apply;

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;

type OwnFieldRead =
  | { ok: true; present: boolean; value: unknown }
  | { ok: false; error: unknown };

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function readOwnField(
  record: Record<string, unknown>,
  key: string
): OwnFieldRead {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch (error) {
    return { ok: false, error };
  }
  if (!desc) {
    return { ok: true, present: false, value: undefined };
  }
  if (reflectApply(hasOwn, desc, ['value'])) {
    return { ok: true, present: true, value: desc.value };
  }
  if (typeof desc.get === 'function') {
    try {
      return {
        ok: true,
        present: true,
        value: reflectApply(desc.get, record, []),
      };
    } catch (error) {
      return { ok: false, error };
    }
  }
  return { ok: true, present: true, value: undefined };
}

function unwrapOwnField(record: Record<string, unknown>, key: string): unknown {
  const result = readOwnField(record, key);
  if (!result.ok) {
    throw result.error;
  }
  return result.value;
}

function snapshotValidBinaryImage(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object') return null;
  if (
    TYPED_ARRAY_TO_STRING_TAG &&
    TYPED_ARRAY_BUFFER &&
    TYPED_ARRAY_BYTE_OFFSET &&
    TYPED_ARRAY_BYTE_LENGTH &&
    ARRAY_BUFFER_BYTE_LENGTH
  ) {
    try {
      if (reflectApply(TYPED_ARRAY_TO_STRING_TAG, value, []) === 'Uint8Array') {
        // ValidateTypedArray: rejects detached AND out-of-bounds views on resized ArrayBuffers without invoking Symbol.species.
        reflectApply(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
        const buffer = reflectApply(
          TYPED_ARRAY_BUFFER,
          value,
          []
        ) as ArrayBuffer;
        const bufferByteLength = reflectApply(
          ARRAY_BUFFER_BYTE_LENGTH,
          buffer,
          []
        ) as number;
        const byteOffset = reflectApply(
          TYPED_ARRAY_BYTE_OFFSET,
          value,
          []
        ) as number;
        const byteLength = reflectApply(
          TYPED_ARRAY_BYTE_LENGTH,
          value,
          []
        ) as number;
        if (
          !Number.isSafeInteger(bufferByteLength) ||
          !Number.isSafeInteger(byteOffset) ||
          !Number.isSafeInteger(byteLength) ||
          byteOffset < 0 ||
          byteLength < 0 ||
          byteOffset + byteLength > bufferByteLength
        ) {
          return null;
        }
        const view = new Uint8Array(buffer, byteOffset, byteLength);
        const copy = new Uint8Array(byteLength);
        copy.set(view);
        return copy;
      }
    } catch {
      // Not a valid non-detached Uint8Array.
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      const byteLength = reflectApply(
        ARRAY_BUFFER_BYTE_LENGTH,
        value,
        []
      ) as number;
      if (!Number.isSafeInteger(byteLength) || byteLength < 0) {
        return null;
      }
      const view = new Uint8Array(value as ArrayBuffer, 0, byteLength);
      const copy = new Uint8Array(byteLength);
      copy.set(view);
      return copy;
    } catch {
      // Not a valid non-detached ArrayBuffer.
    }
  }
  return null;
}

function normalizeVerificationError(error: unknown): {
  ok: false;
  code: string;
  message: string;
} {
  try {
    if (error && typeof error === 'object') {
      const isKite = error instanceof KiteError;
      const isErr = isKite || error instanceof Error;
      const record = error as { code?: unknown; message?: unknown };
      const code = isKite ? record.code : undefined;
      const message = isErr ? record.message : undefined;
      if (
        isKite &&
        typeof code === 'string' &&
        code.length > 0 &&
        typeof message === 'string'
      ) {
        return { ok: false, code, message };
      }
      if (isErr && typeof message === 'string' && message.length > 0) {
        return {
          ok: false,
          code: 'KITE_CERTIFICATE_MISMATCH',
          message,
        };
      }
    }
  } catch {
    // Fall through to safe default.
  }
  return {
    ok: false,
    code: 'KITE_CERTIFICATE_MISMATCH',
    message: 'Certificate verification failed.',
  };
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
    const question = unwrapOwnField(record, 'question');
    if (question !== undefined && typeof question !== 'string') {
      return {
        ok: false,
        code: 'KITE_CONTRACT_INVALID',
        message: 'Question must be a string.',
      };
    }
    const image = snapshotValidBinaryImage(unwrapOwnField(record, 'image'));
    if (!image) {
      return {
        ok: false,
        code: 'KITE_IMAGE_INVALID',
        message: 'Image must be a Uint8Array or ArrayBuffer.',
      };
    }
    const claimed = parseKiteCertificate(unwrapOwnField(record, 'certificate'));
    const session: KiteSession = createKiteSession({
      image,
      graph: unwrapOwnField(record, 'graph'),
      contract: unwrapOwnField(record, 'contract'),
      rules: unwrapOwnField(record, 'rules'),
      completeness: unwrapOwnField(record, 'completeness'),
      changes: unwrapOwnField(record, 'changes'),
      bounds: unwrapOwnField(record, 'bounds'),
    });
    const fresh = await evaluateKiteSession(session, {
      question,
      asOf: unwrapOwnField(record, 'asOf') as string | null | undefined,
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
    return normalizeVerificationError(error);
  }
}
