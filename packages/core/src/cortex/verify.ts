import { evaluateCortexKar } from './kar.js';
import { createCortexSession, type CortexSession } from './session.js';
import {
  createCortexSnapshotCache,
  hasOwnSnapshotField,
  MAX_TRACE_SNAPSHOT_NODES,
  normalizeCortexError,
  snapshotCortexJson,
} from './snapshot.js';
import type { CortexTraceV1, CortexVerification } from './types.js';
import { validateCortexTrace } from './validate.js';
import { retrieveHits } from './retrieve.js';

/**
 * Recompute roots, evidence identity, retrieval receipts, and KAR refs.
 * A successful result means the trace matches the image. It does not mean the answer is true.
 */

const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isNonExoticRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

export async function verifyCortexAnswer(input: {
  image: Uint8Array | ArrayBuffer;
  graph?: unknown;
  question: string;
  result: unknown;
  retriever?: CortexSession['retriever'];
  queryEmbedding?: Float32Array;
}): Promise<CortexVerification> {
  try {
    if (!isNonExoticRecord(input)) {
      return { ok: false, code: 'CORTEX_TRACE_INVALID', message: 'Verification input must be an object.' };
    }
    // Read each input field once from own properties and isolate the untrusted
    // trace in a single-read null-prototype snapshot before async awaits so
    // getter traps, prototype pollution, or concurrent mutations cannot swap
    // rounds, evidence, or receipts after validateCortexTrace runs.
    const image = (hasOwnSnapshotField(input, 'image') ? input.image : undefined) as Uint8Array | ArrayBuffer;
    const graph = hasOwnSnapshotField(input, 'graph') ? input.graph : undefined;
    const question = hasOwnSnapshotField(input, 'question') ? input.question : undefined;
    const rawResult = hasOwnSnapshotField(input, 'result') ? input.result : undefined;
    const retriever = hasOwnSnapshotField(input, 'retriever')
      ? (input.retriever as CortexSession['retriever'])
      : undefined;
    const queryEmbedding = hasOwnSnapshotField(input, 'queryEmbedding')
      ? (input.queryEmbedding as Float32Array | undefined)
      : undefined;
    const traceSnapshot = snapshotCortexJson(
      rawResult,
      'trace',
      createCortexSnapshotCache(),
      MAX_TRACE_SNAPSHOT_NODES
    ) as CortexTraceV1;
    const trace = validateCortexTrace(traceSnapshot);
    if (typeof question !== 'string' || question.trim().replace(/\s+/gu, ' ') !== trace.question) {
      return { ok: false, code: 'CORTEX_ROOT_MISMATCH', message: 'Question does not match the trace.' };
    }
    const session = await createCortexSession({
      image,
      graph,
      retriever,
      policy: trace.policy,
      ...(trace.karPlan !== undefined ? { plan: trace.karPlan } : {}),
    });
    if (!sameImage(session.image, trace.image)) {
      return { ok: false, code: 'CORTEX_IMAGE_INVALID', message: 'Mounted image identity does not match the trace.' };
    }
    if ((trace.karEvaluations?.length ?? 0) > 0 && graph === undefined) {
      return { ok: false, code: 'CORTEX_KAR_UNBOUND', message: 'KAR references require the graph.' };
    }
    const selected = new Map<string, { score: number; excerpt: string; sourceDigest: string; source?: string }>();
    for (const round of trace.rounds) {
      const retrieved = await retrieveHits(session.mounted, trace.policy, round.query, retriever, queryEmbedding);
      const ids = retrieved.hits.map((hit) => hit.id);
      if (ids.join('\u0001') !== round.lexicalHitIds.join('\u0001') || !sameReceipt(retrieved.receipt, round.queryReceipt)) {
        return { ok: false, code: 'CORTEX_RECEIPT_MISMATCH', message: `Retrieval round ${round.round} does not replay.` };
      }
      const hits = new Map(retrieved.hits.map((hit) => [hit.id, hit]));
      for (const id of round.selectedIds) {
        const hit = hits.get(id);
        if (!hit) {
          return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: `Selected id ${id} was not retrieved in round ${round.round}.` };
        }
        if (!selected.has(id)) selected.set(id, hit);
      }
    }
    for (const evidence of trace.selectedEvidence) {
      const hit = selected.get(evidence.id);
      if (!hit) {
        return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: `Evidence ${evidence.id} was not selected by a replayed round.` };
      }
      if (hit.sourceDigest !== evidence.sourceDigest || hit.excerpt !== evidence.excerpt || (hit.source ?? '') !== (evidence.source ?? '')) {
        return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: `Evidence ${evidence.id} does not match the replayed hit.` };
      }
      if (hit.score !== evidence.score) {
        return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: `Evidence ${evidence.id} score does not match retrieval.` };
      }
    }
    if (trace.karEvaluations && trace.karEvaluations.length > 0) {
      for (const ref of trace.karEvaluations) {
        const actual = evaluateCortexKar(session, ref.proposition);
        if (actual.status !== ref.status || actual.karRoot !== ref.karRoot || actual.evidenceSetRoot !== ref.evidenceSetRoot || actual.planDigest !== ref.planDigest) {
          return { ok: false, code: 'CORTEX_KAR_UNBOUND', message: 'KAR reference does not match a fresh evaluation.' };
        }
      }
    }
    return {
      ok: true,
      traceRoot: trace.receipt.traceRoot,
      answerRoot: trace.receipt.answerRoot,
      evidenceRoot: trace.receipt.evidenceRoot,
    };
  } catch (error) {
    const normalized = normalizeCortexError(error, 'Trace verification failed.', 'trace');
    return { ok: false, code: normalized.code, message: normalized.message };
  }
}

function sameImage(actual: CortexTraceV1['image'], expected: CortexTraceV1['image']): boolean {
  return actual.kind === expected.kind
    && actual.stateRoot === expected.stateRoot
    && actual.commitDigest === expected.commitDigest
    && actual.knowledgeRoot === expected.knowledgeRoot;
}

function sameReceipt(
  actual: CortexTraceV1['rounds'][number]['queryReceipt'],
  expected: CortexTraceV1['rounds'][number]['queryReceipt']
): boolean {
  // Compare fields directly: JSON.stringify would honour a toJSON supplied by
  // the trace and could serialize a different receipt than the one stored.
  if (!expected || typeof expected !== 'object' || Array.isArray(expected)) {
    return false;
  }
  if (
    actual.kind !== expected.kind ||
    actual.normalizedQuery !== expected.normalizedQuery
  ) {
    return false;
  }
  if (actual.kind === 'v4-receipt') {
    return (
      expected.kind === 'v4-receipt' &&
      actual.replayHash === expected.replayHash &&
      actual.packDigest === expected.packDigest
    );
  }
  if (actual.kind === 'v5-result') {
    return (
      expected.kind === 'v5-result' &&
      actual.planRoot === expected.planRoot &&
      actual.resultRoot === expected.resultRoot &&
      actual.stateRoot === expected.stateRoot
    );
  }
  return (
    expected.kind === 'host-retriever' &&
    actual.retrieverRoot === expected.retrieverRoot
  );
}
