import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createKarSession,
  inspectKarComplexity,
} from '../dist/experimental/kar/index.js';
import {
  compileCegSource,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

function makeSession() {
  const image = createKnowledgeImageV5({
    actor: 's-core-b-kar-complexity',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'The customer may cancel under section 4.'
        ),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const parsed = parseCegSource(`format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: supports
    to: cancellation
bindings:
  - concept: customer
    evidence: policy
  - concept: cancellation
    evidence: policy
`);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  return createKarSession({ image: image.bytes, graph: compiled.sidecar });
}

test('inspectKarComplexity bounds shared plan DAG blowup, rejects huge sparse arrays, non-finite numbers, and NUL/lone-surrogate propositions', () => {
  const session = makeSession();

  // Shared binary DAG of depth 24 would expand to 2^24 > 16M nodes without a node budget!
  let dag = { leaf: 1 };
  for (let i = 0; i < 24; i += 1) {
    dag = { a: dag, b: dag };
  }
  const start = Date.now();
  const dagRes = inspectKarComplexity(session, dag, 'cancellation');
  assert.equal(dagRes.code, 'KAR_PLAN_INVALID');
  assert.ok(
    Date.now() - start < 2000,
    'DAG rejection must stay bounded and fast'
  );

  // Huge sparse array in plan or session.graph.bindings fails closed immediately
  const sparsePlanRes = inspectKarComplexity(
    session,
    { requirements: { F_S: new Array(10_000_000) } },
    'cancellation'
  );
  assert.equal(sparsePlanRes.code, 'KAR_PLAN_INVALID');

  const sparseSessionRes = inspectKarComplexity(
    {
      ...session,
      graph: { ...session.graph, bindings: new Array(10_000_000) },
    },
    { maxDepth: 2 },
    'cancellation'
  );
  assert.equal(sparseSessionRes.code, 'KAR_GRAPH_INVALID');

  // Non-finite numbers and -0 Proxy length in plan rejected
  for (const badNum of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    -0,
  ]) {
    const res = inspectKarComplexity(
      session,
      { depth: badNum },
      'cancellation'
    );
    assert.equal(res.code, 'KAR_PLAN_INVALID');
  }

  // NUL bytes and lone UTF-16 surrogates in proposition rejected
  for (const badProp of ['cancel\u0000', 'cancel\ud800', 'cancel\udc00']) {
    const res = inspectKarComplexity(session, { maxDepth: 2 }, badProp);
    assert.equal(res.code, 'KAR_PLAN_INVALID');
  }
});
