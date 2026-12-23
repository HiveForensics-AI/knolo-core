import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import { validateKarSidecar } from '../dist/experimental/kar/index.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function makeValidSidecar() {
  const image = createKnowledgeImageV5({
    actor: 'kar-sidecar-snapshot-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Refunds are permitted within 30 days.'),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const evidence = image.objects.map((object) => ({
    id: object.id,
    text: decoder.decode(object.bytes),
  }));
  evidence.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const knowledgeRoot = digest({ version: 1, evidence });
  return {
    version: 1,
    stateRoot: image.stateRoot,
    objectRoot: image.commit.objectRoot,
    commitDigest: image.commitDigest,
    knowledgeRoot,
    graph: {
      version: 1,
      knowledgeRoot,
      provenance: { producer: 'test' },
      nodes: [{ id: 'n1' }],
      relations: [],
      bindings: [
        {
          id: 'b1',
          nodeId: 'n1',
          evidenceId: evidence[0].id,
          requirements: ['refund-allowed'],
        },
      ],
    },
  };
}

test('validateKarSidecar reads each sidecar field at most once so TOCTOU getters/proxies cannot tamper output', () => {
  const valid = makeValidSidecar();
  const counts = {
    version: 0,
    stateRoot: 0,
    objectRoot: 0,
    commitDigest: 0,
    knowledgeRoot: 0,
    graph: 0,
  };

  const toctouSidecar = {
    get version() {
      counts.version += 1;
      return counts.version === 1 ? valid.version : 99;
    },
    get stateRoot() {
      counts.stateRoot += 1;
      return counts.stateRoot === 1 ? valid.stateRoot : 'tampered-state';
    },
    get objectRoot() {
      counts.objectRoot += 1;
      return counts.objectRoot === 1 ? valid.objectRoot : 'tampered-object';
    },
    get commitDigest() {
      counts.commitDigest += 1;
      return counts.commitDigest === 1 ? valid.commitDigest : 'tampered-commit';
    },
    get knowledgeRoot() {
      counts.knowledgeRoot += 1;
      return counts.knowledgeRoot === 1
        ? valid.knowledgeRoot
        : 'sha256-' + 'f'.repeat(64);
    },
    get graph() {
      counts.graph += 1;
      return counts.graph === 1 ? valid.graph : null;
    },
  };

  const res = validateKarSidecar(toctouSidecar);
  assert.equal(res.ok, true);
  assert.deepEqual(counts, {
    version: 1,
    stateRoot: 1,
    objectRoot: 1,
    commitDigest: 1,
    knowledgeRoot: 1,
    graph: 1,
  });
  assert.equal(res.value.stateRoot, valid.stateRoot);
  assert.equal(res.value.objectRoot, valid.objectRoot);
  assert.equal(res.value.commitDigest, valid.commitDigest);
  assert.equal(res.value.knowledgeRoot, valid.knowledgeRoot);
  assert.equal(res.value.graph.knowledgeRoot, valid.knowledgeRoot);

  // Proxy with get trap also reads each field once.
  const proxyCounts = {
    version: 0,
    stateRoot: 0,
    objectRoot: 0,
    commitDigest: 0,
    knowledgeRoot: 0,
    graph: 0,
  };
  const proxied = new Proxy(structuredClone(valid), {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && prop in proxyCounts) {
        proxyCounts[prop] += 1;
        if (proxyCounts[prop] > 1) return 'tampered-on-reread';
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const proxyRes = validateKarSidecar(proxied);
  assert.equal(proxyRes.ok, true);
  assert.deepEqual(proxyCounts, {
    version: 1,
    stateRoot: 1,
    objectRoot: 1,
    commitDigest: 1,
    knowledgeRoot: 1,
    graph: 1,
  });
  assert.equal(proxyRes.value.knowledgeRoot, valid.knowledgeRoot);
});

test('validateKarSidecar requires own enumerable fields, rejects inherited/non-plain objects, and accepts null-proto & cross-realm objects', () => {
  const valid = makeValidSidecar();

  // Null-prototype and cross-realm plain sidecars are accepted.
  const nullProto = Object.assign(Object.create(null), structuredClone(valid));
  assert.equal(validateKarSidecar(nullProto).ok, true);

  const crossRealm = vm.runInNewContext(`(${JSON.stringify(valid)})`);
  assert.equal(validateKarSidecar(crossRealm).ok, true);

  // Inherited fields via instance-local prototypes must be rejected.
  const inheritedFromObj = Object.create(valid);
  assert.equal(validateKarSidecar(inheritedFromObj).ok, false);

  const nullChainProto = Object.assign(Object.create(null), valid);
  const inheritedFromNullProto = Object.create(nullChainProto);
  assert.equal(validateKarSidecar(inheritedFromNullProto).ok, false);

  // Non-plain built-in branded objects must be rejected even with own sidecar fields.
  for (const branded of [
    Object.assign(new Date(0), valid),
    Object.assign(new Map(), valid),
    Object.assign(new Set(), valid),
    Object.assign(/kar/, valid),
    Object.assign(new Error('sidecar'), valid),
    Object.assign(new String('sidecar'), valid),
    Object.setPrototypeOf(Object.assign(new Date(0), valid), null),
  ]) {
    const res = validateKarSidecar(branded);
    assert.equal(res.ok, false);
    assert.equal(res.errors[0].code, 'KAR_SIDECAR_INVALID');
  }

  // Non-enumerable required field must be rejected without invoking non-enumerable getters.
  let nonEnumCalls = 0;
  const withNonEnum = structuredClone(valid);
  delete withNonEnum.version;
  Object.defineProperty(withNonEnum, 'version', {
    enumerable: false,
    configurable: true,
    get() {
      nonEnumCalls += 1;
      return 1;
    },
  });
  const nonEnumRes = validateKarSidecar(withNonEnum);
  assert.equal(nonEnumRes.ok, false);
  assert.equal(nonEnumCalls, 0);

  // Non-enumerable extra hook is ignored without invoking its getter.
  let extraHookCalls = 0;
  const withNonEnumExtra = structuredClone(valid);
  Object.defineProperty(withNonEnumExtra, 'nonEnumHook', {
    enumerable: false,
    configurable: true,
    get() {
      extraHookCalls += 1;
      throw new Error('should not invoke');
    },
  });
  assert.equal(validateKarSidecar(withNonEnumExtra).ok, true);
  assert.equal(extraHookCalls, 0);

  // Extra own fields are not copied into the validated sidecar value.
  const withExtra = { ...structuredClone(valid), extra: true };
  const extraRes = validateKarSidecar(withExtra);
  assert.equal(extraRes.ok, true);
  assert.equal('extra' in extraRes.value, false);
});

test('validateKarSidecar fails closed on throwing getters and revoked Proxies', () => {
  const valid = makeValidSidecar();

  const throwingDigest = structuredClone(valid);
  Object.defineProperty(throwingDigest, 'stateRoot', {
    enumerable: true,
    get() {
      throw new Error('boom');
    },
  });
  const throwingDigestRes = validateKarSidecar(throwingDigest);
  assert.equal(throwingDigestRes.ok, false);
  assert.equal(throwingDigestRes.errors[0].code, 'KAR_SIDECAR_INVALID');

  const throwingGraph = structuredClone(valid);
  Object.defineProperty(throwingGraph, 'graph', {
    enumerable: true,
    get() {
      throw new Error('graph boom');
    },
  });
  const throwingGraphRes = validateKarSidecar(throwingGraph);
  assert.equal(throwingGraphRes.ok, false);
  assert.equal(throwingGraphRes.errors[0].code, 'KAR_GRAPH_INVALID');

  const { proxy: revoked, revoke } = Proxy.revocable(valid, {});
  revoke();
  const revokedRes = validateKarSidecar(revoked);
  assert.equal(revokedRes.ok, false);
  assert.equal(revokedRes.errors[0].code, 'KAR_SIDECAR_INVALID');
});
