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
    actor: 'ceg-quality-readiness-test',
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

test('inspectCegQuality rejects prototype-inherited graph wrappers and array inputs with attached graph', () => {
  const graph = makeGraph();
  const inherited = Object.create({ graph });
  const arrWithGraph = Object.assign([], { graph });

  const inheritedRes = inspectCegQuality(inherited);
  assert.equal(inheritedRes.ok, false);
  assert.equal(inheritedRes.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');

  const arrayRes = inspectCegQuality(arrWithGraph);
  assert.equal(arrayRes.ok, false);
  assert.equal(arrayRes.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');

  // Valid own wrapper and bare graph continue to succeed.
  assert.equal(inspectCegQuality({ graph }).ok, true);
  assert.equal(inspectCegQuality(graph).ok, true);
});

test('inspectKarReadiness rejects non-array plans without throwing and reports sparse holes', () => {
  const graph = makeGraph();

  for (const badPlans of [null, undefined, {}, 'plans', 42]) {
    const res = inspectKarReadiness(graph, badPlans);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0]?.code, 'CEG_PLAN_INVALID');
    assert.equal(res.diagnostics[0]?.path, 'plans');
  }

  const sparse = new Array(2);
  const sparseRes = inspectKarReadiness(graph, sparse);
  assert.equal(sparseRes.ok, true);
  const invalidPaths = sparseRes.readiness.diagnostics
    .filter((d) => d.code === 'CEG_PLAN_INVALID')
    .map((d) => d.path);
  assert.deepEqual(invalidPaths, ['plans[0]', 'plans[1]']);
});
