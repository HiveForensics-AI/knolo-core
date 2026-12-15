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
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return {
        ok: false,
        code: 'KITE_CERTIFICATE_MISMATCH',
        message: 'Verification input must be an object.',
      };
    }
    const record = input as Record<string, unknown>;
    const question = ownField(record, 'question');
    if (question !== undefined && typeof question !== 'string') {
      return {
        ok: false,
        code: 'KITE_CONTRACT_INVALID',
        message: 'Question must be a string.',
      };
    }
    const claimed = parseKiteCertificate(ownField(record, 'certificate'));
    const session: KiteSession = createKiteSession({
      image: ownField(record, 'image') as Uint8Array | ArrayBuffer,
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
