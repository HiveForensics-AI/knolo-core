import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  cloneMeta,
  createPilotImage,
  openKarImage,
  projectKnowledgeImage,
  runKar,
} from '../adapter.mjs';
import { materializeScenario, runScenarioCase } from '../materialize.mjs';
import { SCENARIOS } from '../scenarios.mjs';

function makeFixture() {
  const spec = SCENARIOS[0];
  const built = materializeScenario(spec);
  const honest = runScenarioCase(built, spec.cases[0]);
  return {
    imageBytes: built.image.bytes,
    sidecar: built.sidecar,
    query: spec.query,
    plan: honest.plan,
  };
}

test('runKar snapshots sidecar and graph.knowledgeRoot once (zero TOCTOU) and ignores inherited properties', () => {
  const { imageBytes, sidecar, query, plan } = makeFixture();

  // Flipping sidecar.graph getter: 1st read returns valid graph, 2nd returns unbound graph.
  const unboundGraph = {
    ...sidecar.graph,
    knowledgeRoot: 'sha256-' + 'ff'.repeat(32),
  };
  let graphReads = 0;
  const toctouSidecar = {
    stateRoot: sidecar.stateRoot,
    knowledgeRoot: sidecar.knowledgeRoot,
    get graph() {
      graphReads += 1;
      return graphReads === 1 ? sidecar.graph : unboundGraph;
    },
  };
  const res = runKar(imageBytes, toctouSidecar, query, plan);
  assert.equal(graphReads, 1, 'sidecar.graph must be read at most once');
  assert.equal(res.status, 'SATISFIED');
  assert.equal(res.kar.roots.knowledgeRoot, sidecar.knowledgeRoot);

  // Flipping graph.knowledgeRoot getter on bound path: must be read once (krReads === 1).
  let krReads = 0;
  const toctouGraph = {
    ...sidecar.graph,
    get knowledgeRoot() {
      krReads += 1;
      return krReads === 1
        ? sidecar.knowledgeRoot
        : 'sha256-' + 'ee'.repeat(32);
    },
  };
  const resGraphToctou = runKar(
    imageBytes,
    {
      stateRoot: sidecar.stateRoot,
      knowledgeRoot: sidecar.knowledgeRoot,
      graph: toctouGraph,
    },
    query,
    plan
  );
  assert.equal(resGraphToctou.status, 'SATISFIED');
  assert.equal(krReads, 1, 'graph.knowledgeRoot must be read at most once');

  // Inherited sidecar properties must NOT satisfy binding checks.
  const inheritedSidecar = Object.create({
    stateRoot: sidecar.stateRoot,
    knowledgeRoot: sidecar.knowledgeRoot,
    graph: sidecar.graph,
  });
  const resInherited = runKar(imageBytes, inheritedSidecar, query, plan);
  assert.equal(resInherited.status, 'GRAPH_INVALID');
  assert.deepEqual(resInherited.evidence, []);
});

test('runKar handles revoked Proxies on sidecar, sidecar.stateRoot, and plan with exact statuses', () => {
  const { imageBytes, sidecar, query, plan } = makeFixture();
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedFn = Proxy.revocable(() => {}, {});
  revokedFn.revoke();

  const resRevokedSidecar = runKar(imageBytes, revokedObj.proxy, query, plan);
  assert.equal(resRevokedSidecar.status, 'GRAPH_INVALID');
  assert.deepEqual(resRevokedSidecar.evidence, []);

  const resRevokedFnSidecar = runKar(imageBytes, revokedFn.proxy, query, plan);
  assert.equal(resRevokedFnSidecar.status, 'GRAPH_INVALID');

  // Revoked Proxy on sidecar.stateRoot with valid graph must return GRAPH_NOT_BOUND (not GRAPH_INVALID).
  const resRevokedStateRoot = runKar(
    imageBytes,
    {
      stateRoot: revokedObj.proxy,
      knowledgeRoot: sidecar.knowledgeRoot,
      graph: sidecar.graph,
    },
    query,
    plan
  );
  assert.equal(resRevokedStateRoot.status, 'GRAPH_NOT_BOUND');

  const resRevokedPlan = runKar(imageBytes, sidecar, query, revokedObj.proxy);
  assert.equal(resRevokedPlan.status, 'PLAN_INVALID');
  assert.deepEqual(resRevokedPlan.anchor, {
    mode: null,
    witness: null,
    procedure: null,
    anchorRoot: resRevokedPlan.kar.roots.anchorRoot,
  });

  const resRevokedFnPlan = runKar(imageBytes, sidecar, query, revokedFn.proxy);
  assert.equal(resRevokedFnPlan.status, 'PLAN_INVALID');
});

test('runKar handles IMAGE_REJECTED when mount throws a revoked Proxy or cross-realm Error', () => {
  const { sidecar, query, plan } = makeFixture();
  const revokedErr = Proxy.revocable({}, {});
  revokedErr.revoke();

  const throwingRevokedBytes = new Proxy(new Uint8Array(8), {
    get() {
      throw revokedErr.proxy;
    },
  });
  const resRevokedErr = runKar(throwingRevokedBytes, sidecar, query, plan);
  assert.equal(resRevokedErr.status, 'IMAGE_REJECTED');
  assert.equal(resRevokedErr.reason, 'Image rejected');

  const crossRealmErr = vm.runInNewContext('new Error("cross-realm-failure")');
  const throwingCrossRealmBytes = new Proxy(new Uint8Array(8), {
    get() {
      throw crossRealmErr;
    },
  });
  const resCrossRealm = runKar(throwingCrossRealmBytes, sidecar, query, plan);
  assert.equal(resCrossRealm.status, 'IMAGE_REJECTED');
  assert.equal(resCrossRealm.reason, 'cross-realm-failure');
});

test('openKarImage.evidenceMetadata and runKar.evidence return defensive metadata copies', () => {
  const { imageBytes, sidecar, query, plan } = makeFixture();
  const opened = openKarImage(imageBytes);
  const firstId = opened.evidenceIds()[0];
  const meta1 = opened.evidenceMetadata(firstId);
  assert.ok(meta1 && meta1.meta);
  const originalSource = meta1.meta.source;
  meta1.meta.source = 'tampered-by-caller';

  const meta2 = opened.evidenceMetadata(firstId);
  assert.equal(meta2.meta.source, originalSource);

  const run1 = runKar(imageBytes, sidecar, query, plan);
  assert.equal(run1.status, 'SATISFIED');
  assert.ok(run1.evidence.length > 0);
  const firstEvSource = run1.evidence[0].metadata.meta.source;
  run1.evidence[0].metadata.meta.source = 'tampered-run';

  const run2 = runKar(imageBytes, sidecar, query, plan);
  assert.equal(run2.evidence[0].metadata.meta.source, firstEvSource);
});

test('runKar and createPilotImage support Object.create(null) inputs and SharedArrayBuffer views', () => {
  const nullDoc = Object.assign(Object.create(null), {
    text: 'Null proto doc',
    source: 'null.md',
    label: 'Null',
  });
  const pilot = createPilotImage([nullDoc]);
  const opened = openKarImage(pilot.bytes);
  assert.equal(opened.evidenceIds().length, 1);

  const { imageBytes, sidecar, query, plan } = makeFixture();
  const nullGraph = Object.assign(Object.create(null), sidecar.graph);
  const nullSidecar = Object.assign(Object.create(null), {
    stateRoot: sidecar.stateRoot,
    knowledgeRoot: sidecar.knowledgeRoot,
    graph: nullGraph,
  });
  const nullPlan = Object.assign(Object.create(null), plan);

  const res = runKar(imageBytes, nullSidecar, query, nullPlan);
  assert.equal(res.status, 'SATISFIED');

  // SharedArrayBuffer-backed view (same-realm and cross-realm) in projectKnowledgeImage
  const sab = new SharedArrayBuffer(5);
  const sabView = new Uint8Array(sab);
  sabView.set([104, 101, 108, 108, 111]); // "hello"
  const crossRealmSabView = vm.runInNewContext(`(() => {
    const buf = new SharedArrayBuffer(5);
    const view = new Uint8Array(buf);
    view.set([119, 111, 114, 108, 100]); // "world"
    return view;
  })()`);
  const projected = projectKnowledgeImage({
    stateRoot: 's1',
    commit: { objectRoot: 'o1' },
    commitDigest: 'c1',
    objects: [
      { id: 'e-sab', bytes: sabView },
      { id: 'e-sab-xrealm', bytes: crossRealmSabView },
    ],
  });
  assert.equal(projected.image.evidence[0].text, 'hello');
  assert.equal(projected.image.evidence[1].text, 'world');

  // clonePlainFallback exercised directly via non-structuredCloneable function & symbol:
  // preserves shared DAG references, breaks true cycles safely, and keeps sparse array indices.
  const sharedLeaf = { tag: 'shared-dag-leaf' };
  const sparseArr = new Array(4);
  sparseArr[2] = { at: 2 };
  const cyclicMeta = {
    fn: () => 'non-cloneable-by-structuredClone',
    sym: Symbol('non-cloneable'),
    first: sharedLeaf,
    second: sharedLeaf,
    sparse: sparseArr,
  };
  cyclicMeta.self = cyclicMeta;
  const clonedMeta = cloneMeta(cyclicMeta);
  assert.equal(clonedMeta.first.tag, 'shared-dag-leaf');
  assert.equal(clonedMeta.second.tag, 'shared-dag-leaf');
  assert.equal(clonedMeta.first, clonedMeta.second);
  assert.notEqual(clonedMeta.first, sharedLeaf);
  assert.deepEqual(Object.keys(clonedMeta.self), []);
  assert.equal(clonedMeta.sparse.length, 4);
  assert.equal(0 in clonedMeta.sparse, false);
  assert.equal(1 in clonedMeta.sparse, false);
  assert.equal(2 in clonedMeta.sparse, true);
  assert.equal(clonedMeta.sparse[2].at, 2);

  // Also exercise clonePlainFallback indirectly through openKarImage.evidenceMetadata
  const origStructuredClone = globalThis.structuredClone;
  globalThis.structuredClone = () => {
    throw new Error('forced fallback');
  };
  try {
    const opened = openKarImage(imageBytes);
    const firstId = opened.evidenceIds()[0];
    const fallbackMeta = opened.evidenceMetadata(firstId);
    assert.ok(fallbackMeta && fallbackMeta.meta);
    assert.equal(typeof fallbackMeta.meta.source, 'string');
  } finally {
    globalThis.structuredClone = origStructuredClone;
  }
});

test('createPilotImage rejects sparse arrays, revoked Proxies, invalid Proxy lengths, inherited props, and non-string document fields', () => {
  const revokedObj = Proxy.revocable([], {});
  revokedObj.revoke();
  const revokedFn = Proxy.revocable(() => {}, {});
  revokedFn.revoke();

  assert.throws(() => createPilotImage(revokedObj.proxy), TypeError);
  assert.throws(() => createPilotImage(revokedFn.proxy), TypeError);

  for (const badLen of [Number.NaN, -1, Number.POSITIVE_INFINITY, 1.5]) {
    const badLenProxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(() => createPilotImage(badLenProxy), TypeError);
  }

  const sparse = new Array(2);
  sparse[0] = { text: 'hello', source: 'a.txt', label: 'A' };
  assert.throws(() => createPilotImage(sparse), TypeError);

  const inheritedDoc = Object.create({
    text: 'inherited',
    source: 'a.txt',
    label: 'A',
  });
  assert.throws(() => createPilotImage([inheritedDoc]), TypeError);

  assert.throws(
    () => createPilotImage([{ text: 123, source: 'a.txt', label: 'A' }]),
    TypeError
  );
  assert.throws(
    () => createPilotImage([{ text: 'ok', source: null, label: 'A' }]),
    TypeError
  );
});
