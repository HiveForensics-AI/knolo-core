import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { compileCegSource, validateCegSource } from '../dist/kar/authoring/index.js';
import {
  createKarCoverage,
  renderKarCoverage,
  verifyKarCoverage,
} from '../dist/kar/index.js';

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
    actor: 'kar-coverage-slot-classification',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'The operator must close the valve before opening the bypass.'
        ),
        meta: { source: 'step.txt' },
      },
    ],
  });
  const parsed = validateCegSource(sourceText);
  assert.equal(parsed.ok, true, JSON.stringify(parsed.diagnostics));
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  return {
    image: image.bytes,
    graph: compiled.sidecar,
    nodeId: compiled.sidecar.graph.relations[0].from,
  };
}

function makePlan(nodeId, requirements, floors, patch = {}) {
  return {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId, queryTerm: 'evidence' }] },
    frontierMap: { requires: 'F_S', prohibits: 'F_O' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: {
      F_S: [],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
      ...requirements,
    },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0', ...floors },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: { ...bounds },
    lexical: null,
    ...patch,
  };
}

function slot(row, frontier) {
  return row.slots.find((item) => item.frontier === frontier);
}

function assertVerified(fixture, cases, report) {
  const verified = verifyKarCoverage({
    image: fixture.image,
    graph: fixture.graph,
    cases,
    report,
    manifest: report.manifest,
    rendering: renderKarCoverage(report),
  });
  assert.deepEqual(verified, { ok: true, code: 'VERIFIED', reason: '' });
}

test('floor 0 with non-empty requirements classifies as not-required on met and gap', () => {
  const fixture = makeFixture();
  const cases = [
    {
      id: 'zero-floor-met',
      proposition: 'Zero floor on F_O with non-empty requirements when met',
      plan: makePlan(
        fixture.nodeId,
        { F_S: ['close-valve'], F_O: ['unused-obj'] },
        { F_S: '1', F_O: '0' }
      ),
    },
    {
      id: 'zero-floor-gap',
      proposition: 'Zero floor on F_O with non-empty requirements when gap',
      plan: makePlan(
        fixture.nodeId,
        { F_S: ['missing-req'], F_O: ['unused-obj'] },
        { F_S: '1', F_O: '0' }
      ),
    },
    {
      id: 'zero-floor-nonempty-met',
      proposition: 'Zero floor on F_O in nonempty mode with non-empty requirements when met',
      plan: makePlan(
        fixture.nodeId,
        { F_S: ['unused-req'], F_O: ['unused-obj'] },
        { F_S: '1', F_O: '0' },
        { coverageMode: 'nonempty' }
      ),
    },
    {
      id: 'zero-floor-nonempty-gap',
      proposition: 'Zero floor on F_O in nonempty mode with non-empty requirements when gap',
      plan: makePlan(
        fixture.nodeId,
        { F_S: ['unused-req'], F_O: ['unused-obj'], F_Q: ['unused-q'] },
        { F_S: '1', F_O: '0', F_Q: '1' },
        { coverageMode: 'nonempty' }
      ),
    },
  ];

  const report = createKarCoverage({
    image: fixture.image,
    graph: fixture.graph,
    cases,
  });

  const byId = new Map(report.cases.map((row) => [row.id, row]));

  const met = byId.get('zero-floor-met');
  assert.equal(met.disposition, 'met');
  assert.deepEqual(slot(met, 'F_S'), {
    frontier: 'F_S',
    slot: 'met',
    unadmittedTokens: [],
  });
  assert.deepEqual(slot(met, 'F_O'), {
    frontier: 'F_O',
    slot: 'not-required',
    unadmittedTokens: [],
  });

  const gap = byId.get('zero-floor-gap');
  assert.equal(gap.disposition, 'gap');
  assert.deepEqual(slot(gap, 'F_S'), {
    frontier: 'F_S',
    slot: 'unadmitted',
    unadmittedTokens: ['missing-req'],
  });
  assert.deepEqual(slot(gap, 'F_O'), {
    frontier: 'F_O',
    slot: 'not-required',
    unadmittedTokens: [],
  });

  const nonemptyMet = byId.get('zero-floor-nonempty-met');
  assert.equal(nonemptyMet.disposition, 'met');
  assert.deepEqual(slot(nonemptyMet, 'F_S'), {
    frontier: 'F_S',
    slot: 'met',
    unadmittedTokens: [],
  });
  assert.deepEqual(slot(nonemptyMet, 'F_O'), {
    frontier: 'F_O',
    slot: 'not-required',
    unadmittedTokens: [],
  });

  const nonemptyGap = byId.get('zero-floor-nonempty-gap');
  assert.equal(nonemptyGap.disposition, 'gap');
  assert.deepEqual(slot(nonemptyGap, 'F_O'), {
    frontier: 'F_O',
    slot: 'not-required',
    unadmittedTokens: [],
  });

  assertVerified(fixture, cases, report);
});

test('nonempty coverageMode ignores plan.requirements when classifying slots', () => {
  const fixture = makeFixture();
  const cases = [
    {
      id: 'nonempty-met',
      proposition: 'Nonempty mode met despite non-matching requirements list',
      plan: makePlan(
        fixture.nodeId,
        { F_S: ['not-admitted-token'] },
        { F_S: '1' },
        { coverageMode: 'nonempty' }
      ),
    },
    {
      id: 'nonempty-gap',
      proposition: 'Nonempty mode gap distinguishes admitted vs unadmitted frontiers',
      plan: makePlan(
        fixture.nodeId,
        { F_S: ['not-admitted-token'], F_O: ['other-token'] },
        { F_S: '1', F_O: '1' },
        { coverageMode: 'nonempty' }
      ),
    },
  ];

  const report = createKarCoverage({
    image: fixture.image,
    graph: fixture.graph,
    cases,
  });

  const byId = new Map(report.cases.map((row) => [row.id, row]));

  const met = byId.get('nonempty-met');
  assert.equal(met.disposition, 'met');
  assert.deepEqual(slot(met, 'F_S'), {
    frontier: 'F_S',
    slot: 'met',
    unadmittedTokens: [],
  });

  const gap = byId.get('nonempty-gap');
  assert.equal(gap.disposition, 'gap');
  assert.deepEqual(slot(gap, 'F_S'), {
    frontier: 'F_S',
    slot: 'admitted-but-uncovered',
    unadmittedTokens: [],
  });
  assert.deepEqual(slot(gap, 'F_O'), {
    frontier: 'F_O',
    slot: 'unadmitted',
    unadmittedTokens: [],
  });

  assertVerified(fixture, cases, report);
});

test('partial floors classify admitted-but-uncovered vs unadmitted to match selectCover', () => {
  const fixture = makeFixture();
  const cases = [
    {
      id: 'partial-met',
      proposition: 'Partial floor 0.5 satisfied by 1 of 2 requirements',
      plan: makePlan(
        fixture.nodeId,
        { F_S: ['close-valve', 'missing-step'] },
        { F_S: '0.5' }
      ),
    },
    {
      id: 'partial-gap-frontier-admitted',
      proposition: 'Partial floor 0.5 satisfied on F_S while F_O causes overall gap',
      plan: makePlan(
        fixture.nodeId,
        { F_S: ['close-valve', 'missing-step'], F_O: ['missing-obj'] },
        { F_S: '0.5', F_O: '1' }
      ),
    },
    {
      id: 'partial-gap-frontier-short',
      proposition: 'Partial floor 0.5 unsatisfied by 1 of 3 requirements on F_S',
      plan: makePlan(
        fixture.nodeId,
        { F_S: ['close-valve', 'missing-a', 'missing-b'] },
        { F_S: '0.5' }
      ),
    },
    {
      id: 'partial-search-bound',
      proposition: 'Partial floor 0.5 satisfied on F_S when cover search bound exceeded',
      plan: makePlan(
        fixture.nodeId,
        { F_S: ['close-valve', 'missing-step'] },
        { F_S: '0.5' },
        { bounds: { ...bounds, maxCoverVisits: 0 } }
      ),
    },
  ];

  const report = createKarCoverage({
    image: fixture.image,
    graph: fixture.graph,
    cases,
  });

  const byId = new Map(report.cases.map((row) => [row.id, row]));

  const met = byId.get('partial-met');
  assert.equal(met.disposition, 'met');
  assert.deepEqual(slot(met, 'F_S'), {
    frontier: 'F_S',
    slot: 'met',
    unadmittedTokens: [],
  });

  const gapAdmitted = byId.get('partial-gap-frontier-admitted');
  assert.equal(gapAdmitted.disposition, 'gap');
  assert.deepEqual(slot(gapAdmitted, 'F_S'), {
    frontier: 'F_S',
    slot: 'admitted-but-uncovered',
    unadmittedTokens: [],
  });
  assert.deepEqual(slot(gapAdmitted, 'F_O'), {
    frontier: 'F_O',
    slot: 'unadmitted',
    unadmittedTokens: ['missing-obj'],
  });

  const gapShort = byId.get('partial-gap-frontier-short');
  assert.equal(gapShort.disposition, 'gap');
  assert.deepEqual(slot(gapShort, 'F_S'), {
    frontier: 'F_S',
    slot: 'unadmitted',
    unadmittedTokens: ['missing-a', 'missing-b'],
  });

  const bounded = byId.get('partial-search-bound');
  assert.equal(bounded.status, 'SEARCH_BOUND_EXCEEDED');
  assert.equal(bounded.disposition, 'blocked');
  assert.deepEqual(slot(bounded, 'F_S'), {
    frontier: 'F_S',
    slot: 'admitted-but-uncovered',
    unadmittedTokens: [],
  });

  assertVerified(fixture, cases, report);
});
