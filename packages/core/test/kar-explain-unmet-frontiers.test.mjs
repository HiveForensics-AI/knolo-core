import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  validateCegSource,
} from '../dist/kar/authoring/index.js';
import {
  createKarSession,
  evaluateKar,
  explainKarCertificate,
  explainKarResult,
} from '../dist/kar/index.js';

const source = `format: ceg-source-1
concepts:
  procedure:
    label: Procedure
  valve:
    label: Valve
  bypass:
    label: Bypass
evidence:
  step:
    source: step.txt
  ban:
    source: ban.txt
relations:
  - from: procedure
    type: requires
    to: valve
  - from: procedure
    type: prohibits
    to: bypass
bindings:
  - concept: valve
    evidence: step
    requirements:
      - close-valve
  - concept: bypass
    evidence: ban
    requirements:
      - no-bypass
requirements:
  - close-valve
  - no-bypass
`;

function chunk(name, text) {
  const bytes = new TextEncoder().encode(text);
  return { kind: 'chunk', bytes, meta: { source: name } };
}

function fixture() {
  const image = createKnowledgeImageV5({
    actor: 'kar-explain-unmet',
    sequence: 1,
    objects: [
      chunk('step.txt', 'The operator must close the valve.'),
      chunk('ban.txt', 'The operator must not open the bypass.'),
    ],
  });
  const parsed = validateCegSource(source);
  assert.equal(parsed.ok, true, JSON.stringify(parsed.diagnostics));
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  return {
    session: createKarSession({ image: image.bytes, graph: compiled.sidecar }),
    nodeId: compiled.sidecar.graph.relations[0].from,
  };
}

const { session, nodeId } = fixture();

function evaluate(requirements, floors, patch = {}) {
  const plan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId, queryTerm: 'procedure' }] },
    frontierMap: { requires: 'F_S', prohibits: 'F_O' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: [], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 8,
      maxClosureNodes: 32,
      maxClosureEdges: 32,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 256,
    },
    lexical: null,
    ...patch,
  };
  Object.assign(plan.requirements, requirements);
  Object.assign(plan.floors, floors);
  const result = evaluateKar(session, {
    proposition: 'Which steps does the procedure require?',
    plan,
  });
  assert.equal(result.status, 'UNSATISFIED_EVIDENCE_REQUIREMENTS');
  return result;
}

function unsatisfied(explanation) {
  return /^unsatisfied ([^;]*);/.exec(explanation.abstention.reason)[1];
}

test('the abstention names only the frontiers whose floor is missed', () => {
  const gap = evaluate(
    { F_S: ['close-valve'], F_O: ['missing-permit'] },
    { F_S: '1', F_O: '1' }
  );
  const explanation = explainKarResult(session, gap);
  assert.equal(unsatisfied(explanation), 'F_O');
  assert.match(explanation.lines.join('\n'), /^abstention unsatisfied F_O;/m);
  // The frozen decision is unchanged.
  assert.deepEqual(explanation.coverage.F_S, { covered: 0, required: 1 });
});

test('a frontier with floor 0 is not reported as unsatisfied', () => {
  const optional = evaluate(
    { F_S: ['missing-permit'], F_O: ['no-bypass'] },
    { F_S: '1' }
  );
  assert.equal(unsatisfied(explainKarResult(session, optional)), 'F_S');

  const nonempty = evaluate(
    {},
    { F_S: '1', F_Q: '1' },
    { coverageMode: 'nonempty' }
  );
  assert.equal(unsatisfied(explainKarResult(session, nonempty)), 'F_Q');
});

test('partial coverage that reaches a fractional floor is not a gap', () => {
  const partial = evaluate(
    { F_S: ['close-valve', 'log-entry'], F_O: ['no-bypass', 'missing-permit'] },
    { F_S: '0.5', F_O: '1' }
  );
  assert.equal(unsatisfied(explainKarResult(session, partial)), 'F_O');
});

test('floors that only fail together are all named', () => {
  const together = evaluate(
    { F_S: ['close-valve'], F_O: ['no-bypass'] },
    { F_S: '1', F_O: '1' },
    { cardinalityBound: 1 }
  );
  assert.equal(unsatisfied(explainKarResult(session, together)), 'F_S,F_O');

  // A floor on a frontier without requirements always passes.
  const spare = evaluate(
    { F_S: ['close-valve'], F_O: ['no-bypass'] },
    { F_S: '1', F_O: '1', F_Q: '1' },
    { cardinalityBound: 1 }
  );
  assert.equal(unsatisfied(explainKarResult(session, spare)), 'F_S,F_O');
});

test('a certificate without its session keeps the recorded pairs', () => {
  const gap = evaluate(
    { F_S: ['close-valve'], F_O: ['missing-permit'] },
    { F_S: '1', F_O: '1' }
  );
  const saved = explainKarCertificate(gap.certificate);
  assert.equal(unsatisfied(saved), 'F_S,F_O');
});
