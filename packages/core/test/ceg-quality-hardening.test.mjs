import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  createCegSource,
  inspectCegQuality,
  inspectKarReadiness,
} from '../dist/experimental/kar/authoring/index.js';

function makeGraph() {
  const image = createKnowledgeImageV5({
    actor: 'ceg-quality-hardening-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Contract fact.'),
        meta: { source: 'doc.md', namespace: 'legal' },
      },
    ],
  });
  const built = createCegSource()
    .concept('a', { label: 'Alpha' })
    .concept('b', { label: 'Beta' })
    .evidence('e1', { source: 'doc.md', namespace: 'legal' })
    .relation('a', 'supports', 'b')
    .bind('b', { evidence: 'e1', requirements: ['req-1'] })
    .requirement('req-1')
    .build();
  const compiled = compileCegSource({ source: built.source, image: image.bytes });
  assert.equal(compiled.ok, true);
  return compiled.sidecar.graph;
}

test('inspectCegQuality and inspectKarReadiness reject non-plain graph wrappers and read wrapper.graph once', () => {
  const graph = makeGraph();

  for (const nonPlain of [
    Object.assign(new Date(), { graph }),
    Object.assign(new Map(), { graph }),
    Object.assign(new Uint8Array(2), { graph }),
    { graph: Object.assign(new Date(), graph) },
  ]) {
    const q = inspectCegQuality(nonPlain);
    assert.equal(q.ok, false);
    assert.equal(q.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');

    const r = inspectKarReadiness(nonPlain, []);
    assert.equal(r.ok, false);
    assert.equal(r.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
  }

  // Single-read TOCTOU wrapper: second read would return null.
  let graphReads = 0;
  const toctouWrapper = {
    get graph() {
      graphReads += 1;
      return graphReads === 1 ? graph : null;
    },
  };
  const qOk = inspectCegQuality(toctouWrapper);
  assert.equal(qOk.ok, true);
  assert.equal(graphReads, 1);

  // Throwing wrapper.graph getter fails closed cleanly.
  const throwingWrapper = {
    get graph() {
      throw new Error('boom');
    },
  };
  const qThrow = inspectCegQuality(throwingWrapper);
  assert.equal(qThrow.ok, false);
  assert.equal(qThrow.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');

  // Null-prototype wrapper remains accepted.
  const nullProto = Object.assign(Object.create(null), { graph });
  assert.equal(inspectCegQuality(nullProto).ok, true);
});

test('inspectKarReadiness snapshots plans to block growing-array DoS and throwing element getters', () => {
  const graph = makeGraph();

  // Case A: plan getter pushes onto plans during validatePlan -> loop stays bounded by snapshot.
  const growingDuringValidate = [];
  let pushes = 0;
  const selfPushingPlan = {
    get version() {
      if (pushes < 5) {
        pushes += 1;
        growingDuringValidate.push(selfPushingPlan);
      }
      return 999; // invalid plan version
    },
  };
  growingDuringValidate.push(selfPushingPlan);
  const resA = inspectKarReadiness(graph, growingDuringValidate);
  assert.equal(resA.ok, true);
  const invalidPathsA = resA.readiness.diagnostics
    .filter((d) => d.code === 'CEG_PLAN_INVALID')
    .map((d) => d.path);
  assert.deepEqual(invalidPathsA, ['plans[0]']);

  // Case B: array element getter mutates plans.length during snapshotting -> fails closed immediately.
  const growingDuringSnapshot = [];
  Object.defineProperty(growingDuringSnapshot, '0', {
    enumerable: true,
    configurable: true,
    get() {
      growingDuringSnapshot.push({});
      return {};
    },
  });
  const resB = inspectKarReadiness(graph, growingDuringSnapshot);
  assert.equal(resB.ok, false);
  assert.equal(resB.diagnostics[0]?.code, 'CEG_PLAN_INVALID');

  // Case C: throwing element getter produces CEG_PLAN_INVALID warning instead of throwing.
  const throwingPlans = [];
  Object.defineProperty(throwingPlans, '0', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('plan getter boom');
    },
  });
  const resC = inspectKarReadiness(graph, throwingPlans);
  assert.equal(resC.ok, true);
  assert.ok(
    resC.readiness.diagnostics.some(
      (d) => d.code === 'CEG_PLAN_INVALID' && d.path === 'plans[0]'
    )
  );
});
