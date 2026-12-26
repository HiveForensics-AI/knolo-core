import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyHardConstraints,
  buildPack,
  mountPack,
  query,
  queryWithPlan,
} from '../dist/index.js';

async function createMultiTenantPack() {
  const src = await buildPack(
    [
      {
        id: 'tenant-a-doc',
        namespace: 'tenant-a',
        text: 'confidential roadmap for alpha engineering launch milestones and architecture',
      },
      {
        id: 'tenant-b-doc',
        namespace: 'tenant-b',
        text: 'confidential roadmap for beta finance quarterly budget and compliance',
      },
    ],
    { format: 4, graph: { enabled: false } }
  );
  return mountPack({ src });
}

test('explicit empty or whitespace-only namespace filters fail closed', async () => {
  const pack = await createMultiTenantPack();

  for (const namespace of [[], '', '   ', ['   '], ['', '  \t  ']]) {
    assert.deepEqual(
      query(pack, 'confidential roadmap', { namespace }),
      [],
      `query() should fail closed for namespace=${JSON.stringify(namespace)}`
    );
    assert.deepEqual(
      queryWithPlan(pack, 'confidential roadmap', { namespace }).hits,
      [],
      `queryWithPlan() should fail closed for namespace=${JSON.stringify(namespace)}`
    );
  }
});

test('explicit empty or whitespace-only source filters fail closed', async () => {
  const pack = await createMultiTenantPack();

  for (const source of [[], '', '   ', ['  '], ['', '\t']]) {
    assert.deepEqual(
      query(pack, 'confidential roadmap', { source }),
      [],
      `query() should fail closed for source=${JSON.stringify(source)}`
    );
    assert.deepEqual(
      queryWithPlan(pack, 'confidential roadmap', { source }).hits,
      [],
      `queryWithPlan() should fail closed for source=${JSON.stringify(source)}`
    );
  }
});

test('omitted or undefined namespace/source filters still return matching docs', async () => {
  const pack = await createMultiTenantPack();

  const omittedHits = query(pack, 'confidential roadmap');
  assert.equal(omittedHits.length, 2);

  const undefinedHits = query(pack, 'confidential roadmap', {
    namespace: undefined,
    source: undefined,
  });
  assert.equal(undefinedHits.length, 2);

  const scopedNamespace = query(pack, 'confidential roadmap', {
    namespace: 'tenant-a',
  });
  assert.deepEqual(
    scopedNamespace.map((hit) => hit.namespace),
    ['tenant-a']
  );

  const scopedSource = query(pack, 'confidential roadmap', {
    source: 'tenant-b-doc',
  });
  assert.deepEqual(
    scopedSource.map((hit) => hit.source),
    ['tenant-b-doc']
  );
});

test('applyHardConstraints fails closed on explicit empty Sets and passes through undefined', async () => {
  const pack = await createMultiTenantPack();
  const makeCandidates = () =>
    new Map([
      [0, { tf: new Map(), pos: new Map() }],
      [1, { tf: new Map(), pos: new Map() }],
    ]);

  const emptyNs = makeCandidates();
  applyHardConstraints(pack, emptyNs, { namespace: new Set() });
  assert.equal(emptyNs.size, 0);

  const emptySrc = makeCandidates();
  applyHardConstraints(pack, emptySrc, { source: new Set() });
  assert.equal(emptySrc.size, 0);

  const unscoped = makeCandidates();
  applyHardConstraints(pack, unscoped, {
    namespace: undefined,
    source: undefined,
  });
  assert.equal(unscoped.size, 2);
});
