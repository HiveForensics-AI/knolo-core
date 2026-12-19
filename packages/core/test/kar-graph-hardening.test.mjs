import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKarIndexes,
  isValidCalendarDate,
  prepareGraph,
  prepareImage,
  semanticRootOf,
  unresolvedEvidence,
} from '../dist/experimental/kar/graph.js';

const VALID_ROOT = 'sha256-' + 'a'.repeat(64);

function makeRawGraph(overrides = {}) {
  return {
    version: 1,
    knowledgeRoot: VALID_ROOT,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }, { id: 'n2' }],
    relations: [{ id: 'r1', from: 'n1', relation: 'supports', to: 'n2' }],
    bindings: [
      {
        id: 'b1',
        nodeId: 'n2',
        evidenceId: 'e1',
        requirements: ['req-b', 'req-a'],
        authority: 2,
      },
    ],
    ...overrides,
  };
}

test('isValidCalendarDate rejects non-strings including coercible objects and symbols', () => {
  assert.equal(isValidCalendarDate('2026-12-19'), true);
  assert.equal(isValidCalendarDate('2026-02-29'), false);
  assert.equal(isValidCalendarDate({ toString: () => '2026-12-19' }), false);
  assert.equal(isValidCalendarDate(20261219), false);
  assert.equal(isValidCalendarDate(null), false);
  assert.equal(isValidCalendarDate(Symbol('2026-12-19')), false);
});

test('prepareImage rejects non-plain objects, inherited fields, sparse arrays, TOCTOU getters, and throwing Proxies', () => {
  const inherited = Object.create({ version: 1, evidence: [] });
  assert.equal(prepareImage(inherited), null);

  class CustomImage {
    version = 1;
    evidence = [];
  }
  assert.equal(prepareImage(new CustomImage()), null);

  const sparse = [];
  sparse.length = 1;
  assert.equal(prepareImage({ version: 1, evidence: sparse }), null);

  let idReads = 0;
  const toctouRow = {
    get id() {
      idReads += 1;
      return idReads <= 2 ? 'e1' : '';
    },
    text: 'hello',
  };
  const preparedImage = prepareImage({ version: 1, evidence: [toctouRow] });
  assert.notEqual(preparedImage, null);
  assert.equal(idReads, 1);
  assert.deepEqual(preparedImage.image.evidence, [{ id: 'e1', text: 'hello' }]);

  const throwing = { version: 1, evidence: [] };
  Object.defineProperty(throwing, 'evidence', {
    enumerable: true,
    get() {
      throw new Error('boom');
    },
  });
  assert.equal(prepareImage(throwing), null);

  const { proxy, revoke } = Proxy.revocable({ version: 1, evidence: [] }, {});
  revoke();
  assert.equal(prepareImage(proxy), null);
});

test('prepareGraph rejects inherited properties, reserved keys, sparse arrays, -0 authority, and TOCTOU getters', () => {
  const inheritedGraph = Object.create(makeRawGraph());
  assert.equal(prepareGraph(inheritedGraph), null);

  const withProto = makeRawGraph({
    provenance: JSON.parse('{"producer":"test","__proto__":{"polluted":true}}'),
  });
  assert.equal(prepareGraph(withProto), null);

  const negZeroAuth = makeRawGraph({
    bindings: [
      {
        id: 'b1',
        nodeId: 'n2',
        evidenceId: 'e1',
        requirements: ['req1'],
        authority: -0,
      },
    ],
  });
  assert.equal(prepareGraph(negZeroAuth), null);

  const sparseNodes = [];
  sparseNodes.length = 1;
  assert.equal(prepareGraph(makeRawGraph({ nodes: sparseNodes })), null);

  let nodeReads = 0;
  const toctouNode = {
    get id() {
      nodeReads += 1;
      return nodeReads === 1 ? 'n1' : 'mutated';
    },
  };
  const prepared = prepareGraph(
    makeRawGraph({
      nodes: [toctouNode],
      relations: [],
      bindings: [],
    })
  );
  assert.notEqual(prepared, null);
  assert.equal(nodeReads, 1);
  assert.deepEqual(prepared.nodes, [{ id: 'n1' }]);

  const { proxy, revoke } = Proxy.revocable(makeRawGraph(), {});
  revoke();
  assert.equal(prepareGraph(proxy), null);
});

test('buildKarIndexes, unresolvedEvidence, and semanticRootOf validate graph and texts inputs', () => {
  const valid = prepareGraph(makeRawGraph());
  assert.notEqual(valid, null);

  assert.throws(
    () => buildKarIndexes(null, new Map()),
    /graph must be a plain object/i
  );
  assert.throws(() => buildKarIndexes(valid, {}), /texts must be a Map/i);
  assert.throws(
    () => unresolvedEvidence(null, new Map()),
    /graph must be a plain object/i
  );
  assert.throws(() => unresolvedEvidence(valid, {}), /texts must be a Map/i);
  assert.throws(() => semanticRootOf(null), /graph must be a plain object/i);

  const sparseRelations = [];
  sparseRelations.length = 1;
  assert.throws(
    () => buildKarIndexes({ ...valid, relations: sparseRelations }, new Map()),
    /graph.relations.*sparse/i
  );
});
