import { digest } from '../experimental/kar/canonicalize.js';
import { CortexError } from './errors.js';
import { snapshotCortexJson } from './snapshot.js';
import {
  CORTEX_DOSSIER_FORMAT,
  type CortexDossier,
  type CortexTraceV1,
} from './types.js';
import { validateCortexTrace } from './validate.js';

/**
 * Package a trace. `verified: true` means the dossier body matches the trace.
 * It does not mean the answer is true.
 */
export function createCortexDossier(trace: CortexTraceV1): CortexDossier {
  const valid = validateCortexTrace(trace);
  const body = {
    format: CORTEX_DOSSIER_FORMAT,
    question: valid.question,
    answer: valid.answer,
    selectedEvidence: valid.selectedEvidence,
    citations: valid.answer.citations,
    karEvaluations: valid.karEvaluations ?? [],
    gaps: valid.answer.gaps,
    traceRoot: valid.receipt.traceRoot,
    answerRoot: valid.receipt.answerRoot,
    evidenceRoot: valid.receipt.evidenceRoot,
    verified: true as const,
  };
  return { ...body, dossierRoot: digest(body) };
}

type VerificationFailure = { ok: false; code: string; message: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function fail(code: string, message: string): VerificationFailure {
  return { ok: false, code, message };
}

export function verifyCortexDossier(
  dossier: unknown,
  trace: CortexTraceV1
): { ok: true } | VerificationFailure {
  try {
    // Snapshot the trace once; validation and the expected dossier both read
    // the snapshot, never the caller's object again.
    const traceSnapshot = snapshotCortexJson(trace, 'trace') as CortexTraceV1;
    const valid = validateCortexTrace(traceSnapshot);
    if (!isPlainObject(dossier)) {
      return fail('CORTEX_TRACE_INVALID', 'Dossier must be an object.');
    }
    // Accessors are invoked at most once: the root check and the trace
    // comparison both read the snapshot, never the caller's object again.
    const claimed = snapshotCortexJson(dossier, 'dossier') as Record<
      string,
      unknown
    >;
    if (
      !Object.prototype.hasOwnProperty.call(claimed, 'format') ||
      claimed.format !== CORTEX_DOSSIER_FORMAT
    ) {
      return fail('CORTEX_TRACE_INVALID', 'Unsupported dossier format.');
    }
    if (!Object.prototype.hasOwnProperty.call(claimed, 'dossierRoot')) {
      return fail(
        'CORTEX_ROOT_MISMATCH',
        'Dossier root does not match the dossier body.'
      );
    }
    const dossierRoot = claimed.dossierRoot;
    const body: Record<string, unknown> = {};
    for (const key of Object.keys(claimed)) {
      if (key === 'dossierRoot') continue;
      Object.defineProperty(body, key, {
        value: claimed[key],
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    if (typeof dossierRoot !== 'string' || digest(body) !== dossierRoot) {
      return fail(
        'CORTEX_ROOT_MISMATCH',
        'Dossier root does not match the dossier body.'
      );
    }
    const expected = createCortexDossier(valid);
    if (digest(claimed) !== digest(expected)) {
      return fail(
        'CORTEX_ROOT_MISMATCH',
        'Dossier body does not match the trace.'
      );
    }
    return { ok: true };
  } catch (error) {
    try {
      if (error instanceof CortexError) {
        return fail(error.code, error.message);
      }
      return fail(
        'CORTEX_TRACE_INVALID',
        error instanceof Error ? error.message : 'Dossier verification failed.'
      );
    } catch {
      return fail('CORTEX_TRACE_INVALID', 'Dossier verification failed.');
    }
  }
}
