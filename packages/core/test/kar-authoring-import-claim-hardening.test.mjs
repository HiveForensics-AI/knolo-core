import assert from 'node:assert/strict';
import test from 'node:test';
import { importClaimGraph } from '../dist/experimental/kar/authoring/index.js';

const NOOP = () => {};

test('importClaimGraph rejects empty meta/conflicting selectors, sparse arrays, and prototype-inherited fields', () => {
  const base = {
    version: 1,
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ from: 'a', p: 'supports', to: 'b', evidence: [0] }],
  };

  const emptyMeta = importClaimGraph(base, {
    blockEvidence: { 0: { meta: {} } },
  });
  assert.equal(emptyMeta.ok, false);
  assert.ok(emptyMeta.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));

  const multiStrategy = importClaimGraph(base, {
    blockEvidence: { 0: { objectId: 'o1', source: 'a.md' } },
  });
  assert.equal(multiStrategy.ok, false);

  const extraKey = importClaimGraph(base, {
    blockEvidence: { 0: { objectId: 'o1', extra: true } },
  });
  assert.equal(extraKey.ok, false);

  const strayNamespace = importClaimGraph(base, {
    blockEvidence: { 0: { objectId: 'o1', namespace: 'ns' } },
  });
  assert.equal(strayNamespace.ok, false);

  const inherited = Object.create(base);
  assert.equal(importClaimGraph(inherited).ok, false);

  const localArrProto = Object.create(Array.prototype);
  localArrProto[1] = { id: 'injected' };
  const sparseNodes = Object.setPrototypeOf([{ id: 'a' }], localArrProto);
  sparseNodes.length = 2;
  const sparseRes = importClaimGraph({
    version: 1,
    nodes: sparseNodes,
    edges: [],
  });
  assert.equal(sparseRes.ok, false);

  const hugeSparse = new Array(10_000_000);
  hugeSparse[9_999_999] = { id: 'a' };
  assert.equal(
    importClaimGraph({ version: 1, nodes: hugeSparse, edges: [] }).ok,
    false
  );

  const strippedErrInput = Object.assign(
    Object.setPrototypeOf(new Error('input'), null),
    base
  );
  assert.equal(importClaimGraph(strippedErrInput).ok, false);

  const spoofedErrInput = Object.assign(
    Object.setPrototypeOf(new Error('spoofed'), null),
    { [Symbol.toStringTag]: 'Object', ...base }
  );
  assert.equal(importClaimGraph(spoofedErrInput).ok, false);

  const spoofedErrNode = Object.assign(
    Object.setPrototypeOf(new Error('node'), null),
    { [Symbol.toStringTag]: 'Object', id: 'a' }
  );
  assert.equal(
    importClaimGraph({ version: 1, nodes: [spoofedErrNode], edges: [] }).ok,
    false
  );
});

test('importClaimGraph snapshots selectors once, rejects -0 block keys, revoked proxies, throwing getters, and exotic brands', () => {
  const base = {
    version: 1,
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ from: 'a', p: 'supports', to: 'b', evidence: [0] }],
  };

  let selectorReads = 0;
  const liveSelector = {};
  Object.defineProperty(liveSelector, 'objectId', {
    enumerable: true,
    get() {
      selectorReads += 1;
      return selectorReads === 1 ? 'obj-1' : 'obj-mutated';
    },
  });
  const ok = importClaimGraph(base, {
    blockEvidence: { 0: liveSelector },
  });
  assert.equal(ok.ok, true);
  assert.equal(selectorReads, 1);
  assert.deepEqual(ok.source.evidence['block-0'], { objectId: 'obj-1' });

  const negZeroEdge = importClaimGraph(
    {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ from: 'a', p: 'supports', to: 'b', evidence: [-0] }],
    },
    { blockEvidence: { 0: { objectId: 'obj-1' } } }
  );
  assert.equal(negZeroEdge.ok, true);
  assert.equal(negZeroEdge.source.bindings.length, 0);
  assert.ok(
    negZeroEdge.diagnostics.some(
      (d) => d.code === 'CEG_CLAIM_EVIDENCE_UNMAPPED'
    )
  );

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.equal(importClaimGraph(revoked).ok, false);
  assert.equal(importClaimGraph(base, revoked).ok, false);
  assert.equal(importClaimGraph(base, { blockEvidence: revoked }).ok, false);
  assert.equal(
    importClaimGraph({ version: 1, nodes: revoked, edges: [] }).ok,
    false
  );
  assert.equal(
    importClaimGraph({
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ from: 'a', p: 'supports', to: 'b', evidence: revoked }],
    }).ok,
    false
  );
  assert.equal(
    importClaimGraph(base, { blockEvidence: { 0: revoked } }).ok,
    false
  );

  const throwingGetter = {
    get objectId() {
      throw new Error('getter boom');
    },
  };
  assert.equal(
    importClaimGraph(base, { blockEvidence: { 0: throwingGetter } }).ok,
    false
  );
  assert.equal(
    importClaimGraph({
      version: 1,
      nodes: [
        {
          id: 'a',
          get label() {
            throw new Error('label boom');
          },
        },
      ],
      edges: [],
    }).ok,
    false
  );

  const rejectedPromise = Promise.reject(new Error('rejected'));
  rejectedPromise.catch(NOOP);
  const strippedRejected = Object.assign(
    Object.setPrototypeOf(rejectedPromise, null),
    base
  );
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    base
  );
  const strippedReg = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(NOOP), null),
    base
  );
  const strippedUrl = Object.assign(
    Object.setPrototypeOf(new URL('https://example.com'), null),
    base
  );
  const strippedSearchParams = Object.assign(
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    base
  );
  assert.equal(importClaimGraph(DOMException.prototype).ok, false);
  assert.equal(
    importClaimGraph({ ...base, name: 'x', message: 'y', code: 1 }).ok,
    true
  );
  for (const exotic of [
    strippedRejected,
    strippedWeakRef,
    strippedReg,
    strippedUrl,
    strippedSearchParams,
    Object.assign(
      Object.setPrototypeOf(new AbortController().signal, null),
      base
    ),
    Object.assign(Object.setPrototypeOf(new Blob(['x']), null), base),
    Object.assign(Object.setPrototypeOf(new TextEncoder(), null), base),
    Object.assign(Object.setPrototypeOf(new TextDecoder(), null), base),
    Object.assign(Object.setPrototypeOf(new DOMException('x'), null), base),
    Object.assign(
      Object.setPrototypeOf(new DOMException('x'), Object.prototype),
      base
    ),
    Object.assign(Object.setPrototypeOf((async function* () {})(), null), base),
  ]) {
    assert.equal(importClaimGraph(exotic).ok, false);
  }

  let lenReads = 0;
  const zeroToNegZeroNodes = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.equal(
    importClaimGraph({ version: 1, nodes: zeroToNegZeroNodes, edges: [] }).ok,
    false
  );
});
