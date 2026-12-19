import { digest } from '../experimental/kar/canonicalize.js';
import {
  cloneSnapshotJson,
  createCortexSnapshotCache,
  MAX_DOSSIER_SNAPSHOT_NODES,
  MAX_TRACE_SNAPSHOT_NODES,
  normalizeCortexError,
  snapshotCortexJson,
} from './snapshot.js';
import {
  CORTEX_DOSSIER_FORMAT,
  type CortexDossier,
  type CortexTraceV1,
} from './types.js';
import { validateCortexTrace } from './validate.js';

function ownKarEvaluations(valid: CortexTraceV1) {
  return Object.prototype.hasOwnProperty.call(valid, 'karEvaluations') &&
    valid.karEvaluations !== undefined
    ? valid.karEvaluations
    : [];
}

function buildDossierFromValidatedTrace(valid: CortexTraceV1): CortexDossier {
  const body = {
    format: CORTEX_DOSSIER_FORMAT,
    question: valid.question,
    answer: valid.answer,
    selectedEvidence: valid.selectedEvidence,
    citations: valid.answer.citations,
    karEvaluations: ownKarEvaluations(valid),
    gaps: valid.answer.gaps,
    traceRoot: valid.receipt.traceRoot,
    answerRoot: valid.receipt.answerRoot,
    evidenceRoot: valid.receipt.evidenceRoot,
    verified: true as const,
  };
  return { ...body, dossierRoot: digest(body) };
}

/**
 * Package a trace. `verified: true` means the dossier body matches the trace.
 * It does not mean the answer is true.
 */
export function createCortexDossier(trace: CortexTraceV1): CortexDossier {
  const cache = createCortexSnapshotCache();
  const traceSnapshot = snapshotCortexJson(
    trace,
    'trace',
    cache,
    MAX_TRACE_SNAPSHOT_NODES
  ) as CortexTraceV1;
  const valid = validateCortexTrace(traceSnapshot);
  const dossier = buildDossierFromValidatedTrace(valid);
  // Enforce the exact same projected dossier node budget that
  // verifyCortexDossier enforces, before emitting verified: true.
  snapshotCortexJson(
    dossier,
    'dossier',
    createCortexSnapshotCache(),
    MAX_DOSSIER_SNAPSHOT_NODES
  );
  return cloneSnapshotJson(dossier);
}

type VerificationFailure = { ok: false; code: string; message: string };

function fail(code: string, message: string): VerificationFailure {
  return { ok: false, code, message };
}

export function verifyCortexDossier(
  dossier: unknown,
  trace: CortexTraceV1
): { ok: true } | VerificationFailure {
  try {
    // Share one snapshot cache across trace and dossier so any shared object
    // identity is read at most once while still charging expanded node weight.
    const snapshotCache = createCortexSnapshotCache();
    const traceSnapshot = snapshotCortexJson(
      trace,
      'trace',
      snapshotCache,
      MAX_TRACE_SNAPSHOT_NODES
    ) as CortexTraceV1;
    const valid = validateCortexTrace(traceSnapshot);
    // Reject non-objects and arrays before snapshotting (without calling
    // Object.getPrototypeOf here, so snapshotRecord invokes it at most once).
    if (!dossier || typeof dossier !== 'object' || Array.isArray(dossier)) {
      return fail('CORTEX_TRACE_INVALID', 'Dossier must be an object.');
    }
    const claimedRaw = snapshotCortexJson(
      dossier,
      'dossier',
      snapshotCache,
      MAX_DOSSIER_SNAPSHOT_NODES
    );
    if (
      !claimedRaw ||
      typeof claimedRaw !== 'object' ||
      Array.isArray(claimedRaw)
    ) {
      return fail('CORTEX_TRACE_INVALID', 'Dossier must be an object.');
    }
    const claimed = claimedRaw as Record<string, unknown>;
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
    const body: Record<string, unknown> = Object.create(null);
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
    const expected = buildDossierFromValidatedTrace(valid);
    if (digest(claimed) !== digest(expected)) {
      return fail(
        'CORTEX_ROOT_MISMATCH',
        'Dossier body does not match the trace.'
      );
    }
    return { ok: true };
  } catch (error) {
    const normalized = normalizeCortexError(
      error,
      'Dossier verification failed.',
      'dossier'
    );
    return fail(normalized.code, normalized.message);
  }
}
