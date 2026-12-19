import { digest } from '../experimental/kar/canonicalize.js';
import { CortexError } from './errors.js';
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

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function defineOwn(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function snapshotValue(value: unknown, seen: Set<object>): unknown {
  if (Array.isArray(value)) {
    if (seen.has(value)) throw new TypeError('Circular dossier structure.');
    seen.add(value);
    try {
      const out: unknown[] = new Array(value.length);
      for (let i = 0; i < value.length; i++) {
        out[i] = hasOwn(value, i) ? snapshotValue(value[i], seen) : null;
      }
      return out;
    } finally {
      seen.delete(value);
    }
  }
  if (value && typeof value === 'object') {
    if (!isPlainObject(value)) {
      throw new TypeError('Dossier contains a non-plain object.');
    }
    if (seen.has(value)) throw new TypeError('Circular dossier structure.');
    seen.add(value);
    try {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(value)) {
        defineOwn(out, key, snapshotValue(value[key], seen));
      }
      return out;
    } finally {
      seen.delete(value);
    }
  }
  return value;
}

export function verifyCortexDossier(
  dossier: unknown,
  trace: CortexTraceV1
): { ok: true } | { ok: false; code: string; message: string } {
  try {
    const valid = validateCortexTrace(trace);
    if (!isPlainObject(dossier)) {
      return {
        ok: false,
        code: 'CORTEX_TRACE_INVALID',
        message: 'Dossier must be an object.',
      };
    }
    const snapshot = snapshotValue(dossier, new Set()) as Record<
      string,
      unknown
    >;
    if (
      !hasOwn(snapshot, 'format') ||
      snapshot.format !== CORTEX_DOSSIER_FORMAT
    ) {
      return {
        ok: false,
        code: 'CORTEX_TRACE_INVALID',
        message: 'Unsupported dossier format.',
      };
    }
    if (
      !hasOwn(snapshot, 'dossierRoot') ||
      typeof snapshot.dossierRoot !== 'string'
    ) {
      return {
        ok: false,
        code: 'CORTEX_ROOT_MISMATCH',
        message: 'Dossier root does not match the dossier body.',
      };
    }
    const dossierRoot = snapshot.dossierRoot;
    const body: Record<string, unknown> = {};
    for (const key of Object.keys(snapshot)) {
      if (key !== 'dossierRoot') defineOwn(body, key, snapshot[key]);
    }
    if (digest(body) !== dossierRoot) {
      return {
        ok: false,
        code: 'CORTEX_ROOT_MISMATCH',
        message: 'Dossier root does not match the dossier body.',
      };
    }
    const expected = createCortexDossier(valid);
    if (digest(snapshot) !== digest(expected)) {
      return {
        ok: false,
        code: 'CORTEX_ROOT_MISMATCH',
        message: 'Dossier body does not match the trace.',
      };
    }
    return { ok: true };
  } catch (error) {
    if (error instanceof CortexError)
      return { ok: false, code: error.code, message: error.message };
    return {
      ok: false,
      code: 'CORTEX_TRACE_INVALID',
      message:
        error instanceof Error ? error.message : 'Dossier verification failed.',
    };
  }
}
