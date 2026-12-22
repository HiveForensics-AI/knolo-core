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
import { replayHashBeforeSortedPlans } from './replay_compat.js';
import { retrieveHits, type CortexRetrieval } from './retrieve.js';

/**
 * Recompute roots, evidence identity, retrieval receipts, and KAR refs.
 * A successful result means the trace matches the image. It does not mean the answer is true.
 */
export async function verifyCortexAnswer(input: {
  image: Uint8Array | ArrayBuffer;
  graph?: unknown;
  question: string;
  result: unknown;
  retriever?: CortexSession['retriever'];
  queryEmbedding?: Float32Array;
}): Promise<CortexVerification> {
  try {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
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
      if (ids.join('\u0001') !== round.lexicalHitIds.join('\u0001') || !sameReceipt(retrieved, round.queryReceipt)) {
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
  { receipt: actual, v4Receipt }: CortexRetrieval,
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
      actual.packDigest === expected.packDigest &&
      // Core 6.2.6 and earlier wrote another replay hash for the same receipt.
      (actual.replayHash === expected.replayHash ||
        (v4Receipt !== undefined &&
          replayHashBeforeSortedPlans(v4Receipt) === expected.replayHash))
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
