import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import {
  assertPlanSize,
  evaluateEvidence,
  MAX_KAR_PLAN_BYTES,
  snapshotJsonObject,
  verifyCortexEvidence,
  verifyEvidence,
} from '../dist/evidence.js';

test('assertPlanSize and snapshotJsonObject reject exotics, own __proto__, custom toJSON, and revoked proxies', () => {
  const circular = {};
  circular.self = circular;

  const strippedError = new Error('boom');
  Object.setPrototypeOf(strippedError, null);

  const strippedPromise = Promise.resolve(1);
  Object.setPrototypeOf(strippedPromise, null);

  const strippedMap = new Map([['a', 1]]);
  Object.setPrototypeOf(strippedMap, null);

  const strippedSet = new Set([1]);
  Object.setPrototypeOf(strippedSet, null);

  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, null);

  const spoofedTag = {};
  Object.defineProperty(spoofedTag, Symbol.toStringTag, { value: 'Error' });

  const sparse = [1];
  sparse.length = 3;

  const { proxy: revokedProxy, revoke } = Proxy.revocable({ ok: 1 }, {});
  revoke();

  const poisoned = JSON.parse('{"__proto__":{"tampered":true},"ok":1}');

  for (const bad of [
    circular,
    { id: 1n },
    undefined,
    new Error('err'),
    strippedError,
    strippedPromise,
    strippedMap,
    strippedSet,
    strippedDate,
    { nested: strippedPromise },
    { nested: strippedMap },
    spoofedTag,
    new Date(),
    new RegExp('a'),
    new Map(),
    new Set(),
    new Uint8Array([1, 2]),
    { nested: sparse },
    { toJSON: () => ({ tiny: true }) },
    revokedProxy,
    poisoned,
    { nested: poisoned },
  ]) {
    assert.throws(
      () => assertPlanSize(bad),
      (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
    );
    assert.throws(
      () => snapshotJsonObject(bad, 'payload'),
      (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
    );
  }

  assert.doesNotThrow(() => assertPlanSize({ kind: 'kar', claims: [] }));
});

test('evaluateEvidence, verifyEvidence, and verifyCortexEvidence snapshot getter inputs once and reject nested __proto__ dossiers', async () => {
  let reads = 0;
  const mutatingPlan = {
    get payload() {
      reads += 1;
      return reads === 1 ? 'small' : 'x'.repeat(MAX_KAR_PLAN_BYTES + 10);
    },
  };
  const graphs = new Map([
    [
      'docs',
      {
        graphSha256: 'c'.repeat(64),
        graph: { version: 'kar-1', nodes: [], edges: [] },
        session: {},
      },
    ],
  ]);
  const recorded = [];
  const service = {
    readAuthorizedMount() {
      return {
        id: 'docs',
        byteSha256: 'a'.repeat(64),
        stateRoot: `sha256-${'b'.repeat(64)}`,
        image: { bytes: new Uint8Array([1, 2, 3]) },
      };
    },
    async writeEvidenceReceipt(record) {
      recorded.push(record);
      return { receiptId: `er_${recorded.length}` };
    },
  };

  await assert.rejects(() =>
    evaluateEvidence({
      service,
      graphs,
      caller: { agentId: 'a1' },
      mountId: 'docs',
      proposition: 'p',
      plan: mutatingPlan,
    })
  );
  assert.equal(reads, 1);

  reads = 0;
  const verdict = await verifyEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    proposition: 'p',
    plan: mutatingPlan,
    result: { ok: true },
  });
  assert.equal(verdict.ok, false);
  assert.equal(reads, 1);

  const poisoned = JSON.parse('{"__proto__":{"tampered":true},"ok":1}');
  await assert.rejects(
    () =>
      verifyEvidence({
        service,
        graphs,
        caller: { agentId: 'a1' },
        mountId: 'docs',
        proposition: 'p',
        plan: { ok: 1 },
        dossier: { manifest: poisoned, certificate: { ok: 1 } },
      }),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );

  let imageReads = 0;
  const toctouAnswer = {
    get image() {
      imageReads += 1;
      return imageReads === 1
        ? { knowledgeRoot: 'sha256-first' }
        : { knowledgeRoot: 'sha256-second' };
    },
  };
  await verifyCortexEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    answer: toctouAnswer,
  });
  assert.equal(imageReads, 1);
  assert.equal(recorded[recorded.length - 1].graphSha256, 'c'.repeat(64));
});
