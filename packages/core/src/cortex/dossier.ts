import { digest } from '../experimental/kar/canonicalize.js';
import { CortexError } from './errors.js';
import { CORTEX_DOSSIER_FORMAT, type CortexDossier, type CortexTraceV1 } from './types.js';
import { isPlainObject, isStrictJsonValue, validateCortexTrace } from './validate.js';

const DOSSIER_KEYS = [
  'format',
  'question',
  'answer',
  'selectedEvidence',
  'citations',
  'karEvaluations',
  'gaps',
  'traceRoot',
  'answerRoot',
  'evidenceRoot',
  'verified',
  'dossierRoot',
] as const;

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

export function verifyCortexDossier(dossier: unknown, trace: CortexTraceV1): { ok: true } | { ok: false; code: string; message: string } {
  try {
    const valid = validateCortexTrace(trace);
    if (!isPlainObject(dossier) || !isStrictJsonValue(dossier)) {
      return { ok: false, code: 'CORTEX_TRACE_INVALID', message: 'Dossier must be a valid JSON object.' };
    }
    const keys = Object.keys(dossier);
    if (keys.length !== DOSSIER_KEYS.length || keys.some((key) => !(DOSSIER_KEYS as readonly string[]).includes(key))) {
      return { ok: false, code: 'CORTEX_TRACE_INVALID', message: 'Dossier fields do not match knolo-cortex-dossier-1.' };
    }
    const claimed = dossier as unknown as CortexDossier;
    if (claimed.format !== CORTEX_DOSSIER_FORMAT || claimed.verified !== true) {
      return { ok: false, code: 'CORTEX_TRACE_INVALID', message: 'Unsupported dossier format.' };
    }
    const { dossierRoot, ...body } = claimed;
    if (typeof dossierRoot !== 'string' || digest(body) !== dossierRoot) {
      return { ok: false, code: 'CORTEX_ROOT_MISMATCH', message: 'Dossier root does not match the dossier body.' };
    }
    const expected = createCortexDossier(valid);
    if (digest(claimed) !== digest(expected)) {
      return { ok: false, code: 'CORTEX_ROOT_MISMATCH', message: 'Dossier body does not match the trace.' };
    }
    return { ok: true };
  } catch (error) {
    if (error instanceof CortexError) return { ok: false, code: error.code, message: error.message };
    return { ok: false, code: 'CORTEX_TRACE_INVALID', message: error instanceof Error ? error.message : 'Dossier verification failed.' };
  }
}
