import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate as researchEvaluate } from '../../../research/kar-1/dist/index.js';
import { canonicalize } from '../dist/experimental/kar/canonicalize.js';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  createCegSource,
} from '../dist/kar/authoring/index.js';
import { createKarSession, evaluateKar, verifyKar } from '../dist/kar/index.js';

/** Six passages of 61 to 83 different words. They all share one word. */
const passages = [61, 67, 71, 73, 79, 83].map((size, index) =>
  Array.from({ length: size }, (_, word) =>
    word === 0 ? 'operator' : `term${index}x${word}`
  ).join(' ')
);

test('minimum-cover-redundancy-v1 evaluates and verifies a cover of long passages', () => {
  const image = createKnowledgeImageV5({
    actor: 'kar-redundancy-test',
    sequence: 1,
    objects: passages.map((text, index) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: { source: `step-${index}.txt` },
    })),
  }).bytes;
  let draft = createCegSource().concept('procedure');
  const requirements = passages.map((_, index) => `step-${index}`);
  for (const step of requirements) {
    draft = draft
      .concept(step)
      .evidence(step, { source: `${step}.txt` })
      .relation('procedure', 'requires', step)
      .bind(step, { evidence: step, requirements: [step] })
      .requirement(step);
  }
  const compiled = compileCegSource({ source: draft.build().source, image });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  const graph = compiled.sidecar;
  const plan = {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [
        { nodeId: graph.graph.relations[0].from, queryTerm: 'procedure' },
      ],
    },
    frontierMap: { requires: 'F_S' },
    depth: 1,
    cardinalityBound: 6,
    coverageMode: 'requirements',
    requirements: { F_S: requirements, F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover-redundancy-v1',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 1,
      maxClosureNodes: 16,
      maxClosureEdges: 16,
      maxFrontierEvidence: 16,
      maxRequirementsPerFrontier: 16,
      maxEvidenceBindings: 16,
      maxCoverVisits: 256,
    },
    lexical: null,
  };
  const proposition = 'Which steps does the procedure require?';

  const session = createKarSession({ image, graph });
  const result = evaluateKar(session, { proposition, plan });
  assert.equal(result.status, 'SATISFIED');
  assert.equal(result.certificate.evidenceIds.length, 6);
  const { denominator } = result.certificate.decision.redundancy;
  assert.equal(Number.isSafeInteger(denominator), false);

  // The frozen engine records the same certificate and the same roots.
  assert.equal(
    canonicalize(result.certificate),
    canonicalize(
      researchEvaluate(session.projection, graph.graph, proposition, plan)
    )
  );
  const saved = JSON.parse(JSON.stringify(result.certificate));
  const verdict = verifyKar({ image, graph, proposition, plan, result: saved });
  assert.equal(verdict.ok, true, verdict.reason);
});
