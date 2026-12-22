import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  validateCegSource,
} from '../dist/kar/authoring/index.js';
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
    actor: 'kar-coverage-exotic-test',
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
    image: image.bytes,
    source: parsed.source,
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
    cases: [{ id: 'c1', proposition: 'Is valve closed?', plan }],
  };
}

test('createKarCoverage, verifyKarCoverage, and renderKarCoverage reject reparented exotic built-ins', () => {
  const fixture = makeFixture();
  const report = createKarCoverage(fixture);
  assert.equal(
    verifyKarCoverage({
      ...fixture,
      manifest: report.manifest,
      report,
      rendering: renderKarCoverage(report),
    }).ok,
    true
  );

  const reparentedInput = Object.assign(new Date(), fixture);
  Object.setPrototypeOf(reparentedInput, Object.prototype);
  assert.throws(
    () => createKarCoverage(reparentedInput),
    (err) => err?.code === 'KAR_COVERAGE_INVALID'
  );

  const reparentedCase = Object.assign(new Map(), fixture.cases[0]);
  Object.setPrototypeOf(reparentedCase, null);
  assert.throws(
    () =>
      createKarCoverage({
        image: fixture.image,
        graph: fixture.graph,
        cases: [reparentedCase],
      }),
    (err) => err?.code === 'KAR_COVERAGE_INVALID'
  );

  const reparentedReport = Object.assign(new Set(), report);
  Object.setPrototypeOf(reparentedReport, Object.prototype);
  const verified = verifyKarCoverage({
    ...fixture,
    manifest: report.manifest,
    report: reparentedReport,
  });
  assert.equal(verified.ok, false);
  assert.throws(
    () => renderKarCoverage(reparentedReport),
    (err) => err?.code === 'KAR_COVERAGE_INVALID'
  );
});
