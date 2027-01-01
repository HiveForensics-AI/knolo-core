import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KarError,
  createKarProjectionSession,
  evaluateKar,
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
