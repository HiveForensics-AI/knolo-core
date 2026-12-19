import assert from 'node:assert/strict';
import test from 'node:test';
import { createPilotImage, openKarImage, runKar } from '../adapter.mjs';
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

test('runKar reads sidecar.graph once so a TOCTOU getter cannot swap an unbound graph after rootBound passes', () => {
  const { imageBytes, sidecar, query, plan } = makeFixture();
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

  const result = runKar(imageBytes, toctouSidecar, query, plan);
  assert.equal(graphReads, 1, 'sidecar.graph must be read at most once');
  assert.equal(result.status, 'SATISFIED');
  assert.equal(result.kar.roots.knowledgeRoot, sidecar.knowledgeRoot);
});

test('runKar ignores prototype-inherited sidecar fields instead of treating them as bound', () => {
  const { imageBytes, sidecar, query, plan } = makeFixture();
  const inheritedSidecar = Object.create({
    stateRoot: sidecar.stateRoot,
    knowledgeRoot: sidecar.knowledgeRoot,
    graph: sidecar.graph,
  });

  const result = runKar(imageBytes, inheritedSidecar, query, plan);
  assert.notEqual(result.status, 'SATISFIED');
  assert.ok(
    result.status === 'GRAPH_INVALID' || result.status === 'GRAPH_NOT_BOUND',
    `expected fail-closed status, got ${result.status}`
  );
  assert.deepEqual(result.evidence, []);
});

test('runKar handles revoked object and function Proxies for sidecar and plan without throwing', () => {
  const { imageBytes, sidecar, query, plan } = makeFixture();
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedFn = Proxy.revocable(() => {}, {});
  revokedFn.revoke();

  const resRevokedSidecar = runKar(imageBytes, revokedObj.proxy, query, plan);
  assert.ok(
    resRevokedSidecar.status === 'GRAPH_INVALID' ||
      resRevokedSidecar.status === 'GRAPH_NOT_BOUND'
  );
  assert.deepEqual(resRevokedSidecar.evidence, []);

  const resRevokedFnSidecar = runKar(imageBytes, revokedFn.proxy, query, plan);
  assert.ok(
    resRevokedFnSidecar.status === 'GRAPH_INVALID' ||
      resRevokedFnSidecar.status === 'GRAPH_NOT_BOUND'
  );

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

test('openKarImage.evidenceMetadata returns a defensive copy so caller mutations do not poison cached metadata', () => {
  const { imageBytes } = makeFixture();
  const opened = openKarImage(imageBytes);
  const firstId = opened.evidenceIds()[0];
  const meta1 = opened.evidenceMetadata(firstId);
  assert.ok(meta1 && meta1.meta);
  const originalSource = meta1.meta.source;
  meta1.meta.source = 'tampered-by-caller';

  const meta2 = opened.evidenceMetadata(firstId);
  assert.equal(meta2.meta.source, originalSource);
});

test('createPilotImage rejects sparse arrays, revoked Proxies, and non-string document fields', () => {
  const revokedObj = Proxy.revocable([], {});
  revokedObj.revoke();
  const revokedFn = Proxy.revocable(() => {}, {});
  revokedFn.revoke();

  assert.throws(() => createPilotImage(revokedObj.proxy), TypeError);
  assert.throws(() => createPilotImage(revokedFn.proxy), TypeError);

  const sparse = new Array(2);
  sparse[0] = { text: 'hello', source: 'a.txt', label: 'A' };
  assert.throws(() => createPilotImage(sparse), TypeError);

  assert.throws(
    () => createPilotImage([{ text: 123, source: 'a.txt', label: 'A' }]),
    TypeError
  );
  assert.throws(
    () => createPilotImage([{ text: 'ok', source: null, label: 'A' }]),
    TypeError
  );
});
