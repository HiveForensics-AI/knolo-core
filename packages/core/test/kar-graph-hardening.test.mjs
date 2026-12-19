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

test('buildKarIndexes reads relation/binding/node keys once via own-property validation and sorts relationsByFrom with Schwartzian key', () => {
  let relFromReads = 0;
  let relIdReadsA = 0;
  let relIdReadsB = 0;
  let bindNodeReads = 0;
  let bindEvReads = 0;
  let nodeIdReads = 0;

  const relB = {
    relation: 'supports',
    to: 'n2',
    get from() {
      relFromReads += 1;
      return relFromReads === 1 ? 'n1' : 'mutated';
    },
    get id() {
      relIdReadsB += 1;
      return relIdReadsB === 1 ? 'r2' : 'r0';
    },
  };
  const relA = {
    from: 'n1',
    relation: 'supports',
    to: 'n2',
    get id() {
      relIdReadsA += 1;
      return relIdReadsA === 1 ? 'r1' : 'r9';
    },
  };
  const binding = {
    id: 'b1',
    requirements: [],
    get nodeId() {
      bindNodeReads += 1;
      return bindNodeReads === 1 ? 'n2' : 'mutated';
    },
    get evidenceId() {
      bindEvReads += 1;
      return bindEvReads === 1 ? 'e1' : 'mutated';
    },
  };
  const node = {
    get id() {
      nodeIdReads += 1;
      return nodeIdReads === 1 ? 'n1' : 'mutated';
    },
  };

  const graph = {
    version: 1,
    knowledgeRoot: VALID_ROOT,
    provenance: { producer: 'test' },
    nodes: [node],
    relations: [relB, relA],
    bindings: [binding],
  };

  const indexes = buildKarIndexes(graph, new Map([['e1', 'text']]));
  assert.equal(relFromReads, 1);
  assert.equal(relIdReadsA, 1);
  assert.equal(relIdReadsB, 1);
  assert.equal(bindNodeReads, 1);
  assert.equal(bindEvReads, 1);
  assert.equal(nodeIdReads, 1);
  const fromN1 = indexes.relationsByFrom.get('n1');
  assert.equal(fromN1.length, 2);
  assert.equal(fromN1[0], relA);
  assert.equal(fromN1[1], relB);
  assert.equal(indexes.nodeById.get('n1'), node);
  assert.equal(indexes.bindingsByNode.get('n2')[0], binding);
  assert.equal(indexes.bindingsByEvidence.get('e1')[0], binding);

  assert.throws(
    () =>
      buildKarIndexes(
        {
          ...graph,
          relations: [{ id: 123, from: 'n1', relation: 'supports', to: 'n2' }],
        },
        new Map()
      ),
    /graph\.relations\[0\]\.id must be a string/i
  );
  assert.throws(
    () =>
      buildKarIndexes(
        {
          ...graph,
          nodes: [{ id: 42 }],
        },
        new Map()
      ),
    /graph\.nodes\[0\]\.id must be a string/i
  );
});

test('semanticRootOf reads graph.knowledgeRoot only once (no TOCTOU double-read)', () => {
  const valid = prepareGraph(makeRawGraph());
  const expected = semanticRootOf(valid);

  let rootReads = 0;
  const hostileGraph = {
    version: valid.version,
    provenance: valid.provenance,
    nodes: valid.nodes,
    relations: valid.relations,
    bindings: valid.bindings,
  };
  Object.defineProperty(hostileGraph, 'knowledgeRoot', {
    enumerable: true,
    get() {
      rootReads += 1;
      return rootReads === 1 ? VALID_ROOT : 'sha256-' + 'b'.repeat(64);
    },
  });

  const actual = semanticRootOf(hostileGraph);
  assert.equal(rootReads, 1);
  assert.equal(actual, expected);
});

test('trySnapshotArray and snapshotDenseArrayOrThrow reject -0 Proxy length', () => {
  const negZeroArray = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.equal(prepareGraph(makeRawGraph({ nodes: negZeroArray })), null);
  const valid = prepareGraph(makeRawGraph());
  assert.throws(
    () => buildKarIndexes({ ...valid, relations: negZeroArray }, new Map()),
    /graph\.relations.*invalid length/i
  );
});

test('unresolvedEvidence and buildKarIndexes use intrinsic Map methods and validate string texts entries', () => {
  const valid = prepareGraph(makeRawGraph());

  const spoofedMap = new Map([['e1', 'evidence text']]);
  spoofedMap.has = () => false;
  spoofedMap[Symbol.iterator] = function* () {
    yield ['evil', 'spoofed'];
  };

  assert.equal(unresolvedEvidence(valid, spoofedMap), false);
  const indexes = buildKarIndexes(valid, spoofedMap);
  assert.equal(indexes.evidenceById.has('e1'), true);
  assert.equal(indexes.evidenceById.has('evil'), false);

  const badTexts = new Map([['e1', 12345]]);
  assert.throws(
    () => unresolvedEvidence(valid, badTexts),
    /texts entries must map string ids to string values/i
  );
  assert.throws(
    () => buildKarIndexes(valid, badTexts),
    /texts entries must map string ids to string values/i
  );
});
