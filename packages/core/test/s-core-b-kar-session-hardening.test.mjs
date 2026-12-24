import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KarError,
  createKarProjectionSession,
  evaluateKar,
  validateKarPlan,
} from '../dist/experimental/kar/index.js';
import { prepareImage } from '../dist/experimental/kar/graph.js';

function makeProjectionSession() {
  const imageObj = {
    version: 1,
    evidence: [{ id: 'e1', text: 'Refund policy applies.' }],
  };
  const prepared = prepareImage(imageObj);
  assert.ok(prepared);
  const graph = {
    version: 1,
    knowledgeRoot: prepared.knowledgeRoot,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }],
    relations: [],
    bindings: [
      { id: 'b1', nodeId: 'n1', evidenceId: 'e1', requirements: ['r1'] },
    ],
  };
  const session = createKarProjectionSession({ image: imageObj, graph });
  return { imageObj, graph, session };
}

test('createKarProjectionSession and evaluateKar reject prototype-stripped Errors, spoofed toStringTag, and arguments', () => {
  const { imageObj, graph, session } = makeProjectionSession();

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  strippedError.image = imageObj;
  strippedError.graph = graph;
  strippedError.proposition = 'Refund?';
  strippedError.plan = {};

  const argsObj = (function () {
    return arguments;
  })();
  argsObj.image = imageObj;
  argsObj.graph = graph;

  for (const exotic of [
    strippedError,
    argsObj,
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new WeakRef({}), null),
    null,
  ]) {
    assert.throws(
      () => createKarProjectionSession(exotic),
      (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
    );
    assert.throws(
      () => evaluateKar(exotic, { proposition: 'Refund?', plan: {} }),
      (err) => err instanceof KarError && err.code === 'KAR_GRAPH_INVALID'
    );
    const evalBadInput = evaluateKar(session, exotic);
    assert.equal(evalBadInput.status, 'PLAN_INVALID');
    const evalBadPlan = evaluateKar(session, {
      proposition: 'Refund?',
      plan: exotic,
    });
    assert.equal(evalBadPlan.status, 'PLAN_INVALID');
  }
});

test('evaluateKar bounds plan DAG expansion and rejects -0 numbers and huge sparse plan arrays', () => {
  const { session } = makeProjectionSession();

  let dag = { leaf: 1 };
  for (let i = 0; i < 22; i += 1) {
    dag = { left: dag, right: dag };
  }
  const dagRes = evaluateKar(session, { proposition: 'Refund?', plan: dag });
  assert.equal(dagRes.status, 'PLAN_INVALID');

  const negZeroRes = evaluateKar(session, {
    proposition: 'Refund?',
    plan: { version: 1, depth: -0 },
  });
  assert.equal(negZeroRes.status, 'PLAN_INVALID');

  const sparseRes = evaluateKar(session, {
    proposition: 'Refund?',
    plan: { version: 1, list: new Array(10_000_000) },
  });
  assert.equal(sparseRes.status, 'PLAN_INVALID');
});

test('evaluateKar accepts a valid plan that lists more than 25,000 evidence ids', () => {
  const { session } = makeProjectionSession();
  const ids = Array.from(
    { length: 30_000 },
    (_, i) => `x${String(i).padStart(6, '0')}`
  );
  const plan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId: 'n1' }] },
    frontierMap: { supports: 'F_S' },
    depth: 1,
    cardinalityBound: 1,
    coverageMode: 'requirements',
    requirements: { F_S: ['r1'], F_O: [], F_Q: [], F_A: [], F_T: [] },
    floors: { F_S: '0', F_O: '0', F_Q: '0', F_A: '0', F_T: '0' },
    profile: 'minimum-cover',
    asOf: '2026-01-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 10,
      maxFrontierEvidence: 50_000,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 50_000,
      maxCoverVisits: 1_000,
    },
    lexical: { frontier: 'F_S', evidenceIds: ['e1', ...ids] },
  };
  assert.equal(validateKarPlan(plan).ok, true);
  const result = evaluateKar(session, { proposition: 'Refund?', plan });
  // The image has none of the other ids, which is a finding about the graph,
  // not about the plan.
  assert.equal(result.status, 'GRAPH_NOT_BOUND');
  assert.deepEqual(result.plan?.lexical, plan.lexical);

  // Every object needs the slow plain-object checks, so 25,000 is still the limit for them.
  const witness = new Array(25_000).fill({ nodeId: 'n1' });
  const objects = { ...plan, anchor: { mode: 'supplied', witness } };
  assert.equal(validateKarPlan(objects).ok, true);
  assert.equal(evaluateKar(session, { proposition: 'Refund?', plan: objects }).status, 'PLAN_INVALID');
});
