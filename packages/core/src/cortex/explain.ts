import type {
  CortexCitationV1,
  CortexExplanation,
  CortexTraceV1,
} from './types.js';
import { CortexError } from './errors.js';
import { snapshotCortexJson } from './snapshot.js';
import { validateCortexTrace } from './validate.js';

/** Project a trace. This does not retrieve and it does not judge the answer. */
export function explainCortexAnswer(trace: CortexTraceV1): CortexExplanation {
  // Snapshot once so validation, grouping, and the returned projection all see
  // the same own, plain, dense data even if the input has accessors.
  let snapshot: CortexTraceV1;
  try {
    snapshot = snapshotCortexJson(trace, 'trace') as CortexTraceV1;
  } catch (error) {
    if (
      error instanceof CortexError &&
      typeof error.code === 'string' &&
      typeof error.message === 'string'
    ) {
      throw error;
    }
    // Revoked proxies and throwing traps surface as native errors; report
    // them as an invalid trace instead.
    throw new CortexError(
      'CORTEX_TRACE_INVALID',
      'Cortex trace could not be read.',
      'trace'
    );
  }
  const valid = validateCortexTrace(snapshot);
  // A Map keyed copy grouped into a null-prototype object: an evidenceId such
  // as 'toString', 'constructor', or '__proto__' never resolves to an
  // inherited Object.prototype member.
  const grouped = new Map<string, CortexCitationV1[]>();
  for (const citation of valid.answer.citations) {
    const evidenceId = citation.evidenceId;
    const list = grouped.get(evidenceId);
    if (list) {
      list.push({ ...citation });
    } else {
      grouped.set(evidenceId, [{ ...citation }]);
    }
  }
  const citationMap: CortexExplanation['citationMap'] = Object.create(
    null
  ) as CortexExplanation['citationMap'];
  for (const [evidenceId, list] of grouped) {
    Object.defineProperty(citationMap, evidenceId, {
      value: list,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return {
    question: valid.question,
    rounds: structuredClone(valid.rounds),
    selectedEvidence: structuredClone(valid.selectedEvidence),
    rejectedEvidence: structuredClone(
      valid.rounds.flatMap((round) => round.rejected)
    ),
    gaps: structuredClone(valid.answer.gaps),
    karEvaluations: structuredClone(valid.karEvaluations ?? []),
    citationMap,
    finalAnswer: structuredClone(valid.answer),
  };
}

export const explainCortexTrace = explainCortexAnswer;
