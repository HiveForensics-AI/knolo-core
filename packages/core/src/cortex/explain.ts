import { CortexError } from './errors.js';
import {
  cloneSnapshotJson,
  createCortexSnapshotCache,
  defineSnapshotProperty,
  hasOwnSnapshotField,
  MAX_TRACE_SNAPSHOT_NODES,
  normalizeCortexError,
  snapshotCortexJson,
} from './snapshot.js';
import type {
  CortexCitationV1,
  CortexExplanation,
  CortexTraceV1,
} from './types.js';
import { validateCortexTrace } from './validate.js';

/**
 * Turn a validated trace into the audit view a reviewer reads.
 */
export function explainCortexAnswer(trace: CortexTraceV1): CortexExplanation {
  try {
    const snapshot = snapshotCortexJson(
      trace,
      'trace',
      createCortexSnapshotCache(),
      MAX_TRACE_SNAPSHOT_NODES
    );
    const valid = validateCortexTrace(snapshot);
    // A Map keyed copy grouped into a null-prototype object: an evidenceId such
    // as 'toString', 'constructor', or '__proto__' never resolves to an
    // inherited Object.prototype member.
    const grouped = new Map<string, CortexCitationV1[]>();
    for (const citation of valid.answer.citations) {
      const evidenceId = citation.evidenceId;
      const clonedCitation = cloneSnapshotJson(citation);
      const list = grouped.get(evidenceId);
      if (list) {
        defineSnapshotProperty(list, list.length, clonedCitation);
      } else {
        const initial: CortexCitationV1[] = [];
        defineSnapshotProperty(initial, 0, clonedCitation);
        grouped.set(evidenceId, initial);
      }
    }
    const citationMap: CortexExplanation['citationMap'] = Object.create(
      null
    ) as CortexExplanation['citationMap'];
    for (const [evidenceId, list] of grouped) {
      defineSnapshotProperty(citationMap, evidenceId, list);
    }
    const karEvaluations =
      hasOwnSnapshotField(valid, 'karEvaluations') &&
      valid.karEvaluations !== undefined
        ? valid.karEvaluations
        : [];
    return {
      question: valid.question,
      rounds: cloneSnapshotJson(valid.rounds),
      selectedEvidence: cloneSnapshotJson(valid.selectedEvidence),
      rejectedEvidence: cloneSnapshotJson(
        valid.rounds.flatMap((round) => round.rejected)
      ),
      gaps: cloneSnapshotJson(valid.answer.gaps),
      karEvaluations: cloneSnapshotJson(karEvaluations),
      citationMap,
      finalAnswer: cloneSnapshotJson(valid.answer),
    };
  } catch (error) {
    const normalized = normalizeCortexError(
      error,
      'Cortex trace could not be read.',
      'trace'
    );
    throw new CortexError(normalized.code, normalized.message, normalized.path);
  }
}

export const explainCortexTrace = explainCortexAnswer;
