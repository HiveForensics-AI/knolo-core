import { evaluateCortexKar } from './kar.js';
import { createCortexSession, type CortexSession } from './session.js';
import type { CortexTraceV1, CortexVerification } from './types.js';
import { validateCortexTrace } from './validate.js';
import { CortexError } from './errors.js';
import { retrieveHits } from './retrieve.js';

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
    const trace = validateCortexTrace(input.result);
    if (typeof input.question !== 'string' || input.question.trim().replace(/\s+/gu, ' ') !== trace.question) {
      return { ok: false, code: 'CORTEX_ROOT_MISMATCH', message: 'Question does not match the trace.' };
    }
    if (input.queryEmbedding && !trace.policy.allowSemanticRerank) {
      return { ok: false, code: 'CORTEX_POLICY_INVALID', message: 'queryEmbedding requires allowSemanticRerank.' };
    }
    const session = await createCortexSession({
      image: input.image,
      graph: input.graph,
      retriever: input.retriever,
      policy: trace.policy,
      ...(trace.karPlan !== undefined ? { plan: trace.karPlan } : {}),
    });
    if (!sameImage(session.image, trace.image)) {
      return { ok: false, code: 'CORTEX_IMAGE_INVALID', message: 'Mounted image identity does not match the trace.' };
    }
    if ((trace.karEvaluations?.length ?? 0) > 0 && input.graph === undefined) {
      return { ok: false, code: 'CORTEX_KAR_UNBOUND', message: 'KAR references require the graph.' };
    }
    const selected = new Map<string, { id: string; score: number; excerpt: string; sourceDigest: string; source?: string }>();
    for (const round of trace.rounds) {
      const retrieved = await retrieveHits(session.mounted, trace.policy, round.query, input.retriever, input.queryEmbedding);
      const ids = retrieved.hits.map((hit) => hit.id);
      if (!sameStringArray(ids, round.lexicalHitIds) || !sameReceipt(retrieved.receipt, round.queryReceipt)) {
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
    const expectedSelected = [...selected.values()]
      .sort((left, right) => right.score - left.score || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
      .slice(0, trace.policy.maxEvidenceInAnswer);
    const expectedIds = new Set(expectedSelected.map((item) => item.id));
    if (trace.selectedEvidence.length !== expectedSelected.length) {
      return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: 'Selected evidence does not match the replayed rounds.' };
    }
    for (const evidence of trace.selectedEvidence) {
      if (!expectedIds.has(evidence.id)) {
        return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: `Evidence ${evidence.id} was not selected by a replayed round.` };
      }
      const hit = selected.get(evidence.id);
      if (!hit) {
        return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: `Evidence ${evidence.id} was not selected by a replayed round.` };
      }
      if (hit.sourceDigest !== evidence.sourceDigest || hit.excerpt !== evidence.excerpt || hit.source !== evidence.source) {
        return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: `Evidence ${evidence.id} does not match the replayed hit.` };
      }
      if (hit.score !== evidence.score) {
        return { ok: false, code: 'CORTEX_EVIDENCE_UNBOUND', message: `Evidence ${evidence.id} score does not match retrieval.` };
      }
    }
    if (trace.karEvaluations && trace.karEvaluations.length > 0) {
      for (const ref of trace.karEvaluations) {
        if (ref.proposition !== trace.question) {
          return { ok: false, code: 'CORTEX_KAR_UNBOUND', message: 'KAR reference proposition does not match the trace question.' };
        }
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
    if (error instanceof CortexError) return { ok: false, code: error.code, message: error.message };
    return { ok: false, code: 'CORTEX_TRACE_INVALID', message: error instanceof Error ? error.message : 'Trace verification failed.' };
  }
}

function sameImage(actual: CortexTraceV1['image'], expected: CortexTraceV1['image']): boolean {
  return actual.kind === expected.kind
    && actual.stateRoot === expected.stateRoot
    && actual.commitDigest === expected.commitDigest
    && actual.knowledgeRoot === expected.knowledgeRoot;
}

function sameStringArray(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function sameReceipt(actual: CortexTraceV1['rounds'][number]['queryReceipt'], expected: CortexTraceV1['rounds'][number]['queryReceipt']): boolean {
  if (actual.kind !== expected.kind || actual.normalizedQuery !== expected.normalizedQuery) return false;
  if (actual.kind === 'v4-receipt' && expected.kind === 'v4-receipt') {
    return actual.replayHash === expected.replayHash && actual.packDigest === expected.packDigest;
  }
  if (actual.kind === 'v5-result' && expected.kind === 'v5-result') {
    return actual.planRoot === expected.planRoot && actual.resultRoot === expected.resultRoot && actual.stateRoot === expected.stateRoot;
  }
  if (actual.kind === 'host-retriever' && expected.kind === 'host-retriever') {
    return actual.retrieverRoot === expected.retrieverRoot;
  }
  return false;
}
