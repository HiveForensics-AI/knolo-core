import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  validateCegSource,
} from '../dist/kar/authoring/index.js';
import { createKarCoverage, verifyKarCoverage } from '../dist/kar/index.js';

const bounds = {
  maxAnchorNodes: 8,
  maxClosureNodes: 32,
  maxClosureEdges: 32,
  maxFrontierEvidence: 8,
  maxRequirementsPerFrontier: 4,
  maxEvidenceBindings: 8,
  maxCoverVisits: 256,
};

const sourceText = `format: ceg-source-1
concepts:
  procedure:
    label: Procedure
  valve:
    label: Valve
evidence:
  step:
    source: step.txt
relations:
  - from: procedure
    type: requires
    to: valve
bindings:
  - concept: valve
    evidence: step
    requirements:
      - close-valve
requirements:
  - close-valve
`;

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 'kar-coverage-plan-snapshot',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('The operator must close the valve.'),
        meta: { source: 'step.txt' },
      },
    ],
  });
  const parsed = validateCegSource(sourceText);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const nodeId = compiled.sidecar.graph.relations[0].from;
  const plan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId, queryTerm: 'valve' }] },
    frontierMap: { requires: 'F_S', prohibits: 'F_O' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: ['close-valve'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: { ...bounds },
    lexical: null,
  };
  return {
    image: image.bytes,
    graph: compiled.sidecar,
    plan,
  };
}

test('createKarCoverage snapshots each case plan once for evaluation and slot computation', () => {
  const fixture = makeFixture();
  let reads = 0;
  const toctouPlan = {
    version: fixture.plan.version,
    anchor: fixture.plan.anchor,
    frontierMap: fixture.plan.frontierMap,
    depth: fixture.plan.depth,
    cardinalityBound: fixture.plan.cardinalityBound,
    coverageMode: fixture.plan.coverageMode,
    floors: fixture.plan.floors,
    profile: fixture.plan.profile,
    asOf: fixture.plan.asOf,
    minAuthority: fixture.plan.minAuthority,
    bounds: fixture.plan.bounds,
    lexical: fixture.plan.lexical,
  };
  Object.defineProperty(toctouPlan, 'requirements', {
    enumerable: true,
    get() {
      reads += 1;
      if (reads === 1) {
        return { F_S: ['close-valve'], F_O: [], F_Q: [], F_T: [], F_A: [] };
      }
      return { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] };
    },
  });

  const report = createKarCoverage({
    image: fixture.image,
    graph: fixture.graph,
    cases: [{ id: 'c1', proposition: 'Is valve closed?', plan: toctouPlan }],
  });

  assert.equal(reads, 1);
  assert.equal(report.cases[0].status, 'SATISFIED');
  assert.equal(report.cases[0].disposition, 'met');
  const supportSlot = report.cases[0].slots.find(
    (slot) => slot.frontier === 'F_S'
  );
  assert.equal(supportSlot?.slot, 'met');
});

test('createKarCoverage handles throwing plan getters via PLAN_INVALID instead of crashing in slotsFor', () => {
  const fixture = makeFixture();
  const throwingPlan = {
    ...fixture.plan,
  };
  Object.defineProperty(throwingPlan, 'depth', {
    enumerable: true,
    get() {
      throw new Error('boom-plan-depth');
    },
  });

  const report = createKarCoverage({
    image: fixture.image,
    graph: fixture.graph,
    cases: [
      { id: 'bad-plan', proposition: 'Is valve closed?', plan: throwingPlan },
    ],
  });

  assert.equal(report.cases[0].status, 'PLAN_INVALID');
  assert.equal(report.cases[0].disposition, 'blocked');
  assert.equal(
    report.cases[0].slots.every((slot) => slot.slot === 'not-evaluated'),
    true
  );

  const verdict = verifyKarCoverage({
    image: fixture.image,
    graph: fixture.graph,
    cases: [
      { id: 'bad-plan', proposition: 'Is valve closed?', plan: throwingPlan },
    ],
    manifest: report.manifest,
    report,
  });
  assert.equal(verdict.ok, true, verdict.reason);
});
