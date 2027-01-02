import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  fixtureRoot,
  frontierIds,
  materializeScenario,
  selectedIds,
  writeFixtures,
} from '../materialize.mjs';

function validSpec(overrides = {}) {
  return {
    id: 'safe-scenario',
    query: 'q',
    documents: [{ label: 'docA', source: 'a.txt', text: 'alpha' }],
    nodes: ['n1'],
    relations: [],
    bindings: [{ id: 'b1', nodeId: 'n1', evidence: 'docA', requirements: [] }],
    cases: [],
    ...overrides,
  };
}

test('materializeScenario rejects path-traversal ids, duplicate document labels, and unknown binding labels', () => {
  for (const badId of ['..', '../escape', 'a/b', 'a\\b', '', 'bad\0id']) {
    assert.throws(
      () => materializeScenario(validSpec({ id: badId })),
      /Invalid fixture scenario id/
    );
  }

  assert.throws(
    () =>
      materializeScenario(
        validSpec({
          documents: [
            { label: 'dup', source: 'a.txt', text: 'a' },
            { label: 'dup', source: 'b.txt', text: 'b' },
          ],
        })
      ),
    /Duplicate document label/
  );

  assert.throws(
    () =>
      materializeScenario(
        validSpec({
          bindings: [
            {
              id: 'b1',
              nodeId: 'n1',
              evidence: 'missing-label',
              requirements: [],
            },
          ],
        })
      ),
    /Unknown evidence label "missing-label"/
  );
});

test('selectedIds, frontierIds, and writeFixtures fail closed on unknown labels and traversal case names', () => {
  const built = materializeScenario(validSpec());
  assert.throws(
    () => selectedIds(built, { kind: 'set', labels: ['missing'] }),
    /Unknown evidence label "missing"/
  );
  assert.throws(
    () =>
      frontierIds(built, {
        F_S: ['missing'],
        F_O: [],
        F_Q: [],
        F_T: [],
        F_A: [],
      }),
    /Unknown evidence label "missing"/
  );
  assert.throws(
    () =>
      writeFixtures([
        validSpec({
          cases: [{ name: '../pwn', patch: {} }],
        }),
      ]),
    /Invalid fixture case name/
  );
  assert.equal(fs.existsSync(path.join(fixtureRoot, 'safe-scenario')), false);

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.throws(
    () => materializeScenario(revoked.proxy),
    /materializeScenario requires a scenario object/
  );
  assert.throws(
    () => materializeScenario(validSpec({ documents: revoked.proxy })),
    /materializeScenario requires documents, nodes, relations, and bindings arrays/
  );
  assert.throws(
    () => selectedIds(built, revoked.proxy),
    /selectedIds requires selection\.labels array/
  );
  assert.throws(
    () => selectedIds(built, { kind: 'set', labels: revoked.proxy }),
    /selectedIds requires selection\.labels array/
  );
  assert.throws(
    () => frontierIds(built, revoked.proxy),
    /frontierIds requires a frontiers object/
  );
  assert.throws(
    () =>
      frontierIds(built, {
        F_S: revoked.proxy,
        F_O: [],
        F_Q: [],
        F_T: [],
        F_A: [],
      }),
    /frontierIds requires an array for F_S/
  );
  assert.throws(
    () => writeFixtures(revoked.proxy),
    /writeFixtures requires an array of scenarios/
  );

  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const strippedExotics = [
    Object.assign(Object.setPrototypeOf(new WeakRef({}), null), validSpec()),
    Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      validSpec()
    ),
    Object.assign(Object.setPrototypeOf(Promise.resolve(), null), validSpec()),
    Object.assign(Object.setPrototypeOf(rejected, null), validSpec()),
  ];
  for (const exotic of strippedExotics) {
    assert.throws(
      () => materializeScenario(exotic),
      /materializeScenario requires a scenario object/
    );
  }
});

test('materialize helpers fail closed on Symbol/null-proto ids, custom prototypes, sparse/-0 arrays, and revoked built', () => {
  const { proxy: revokedVal, revoke: revokeVal } = Proxy.revocable({}, {});
  revokeVal();
  for (const badId of [Symbol('id'), Object.create(null), revokedVal]) {
    assert.throws(
      () => materializeScenario(validSpec({ id: badId })),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Invalid fixture scenario id/.test(err.message)
    );
  }

  class CustomSpec {
    constructor() {
      Object.assign(this, validSpec());
    }
  }
  const strippedMapSpec = Object.assign(
    Object.setPrototypeOf(new Map(), null),
    validSpec()
  );
  for (const exotic of [new CustomSpec(), strippedMapSpec, new Date()]) {
    assert.throws(
      () => materializeScenario(exotic),
      /materializeScenario requires a scenario object/
    );
  }

  const built = materializeScenario(validSpec());
  const negZeroLabels = new Proxy(['docA'], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => selectedIds(built, { kind: 'set', labels: negZeroLabels }),
    /selectedIds requires selection\.labels array/
  );
  const sparseLabels = new Array(2);
  sparseLabels[0] = 'docA';
  assert.throws(
    () => selectedIds(built, { kind: 'set', labels: sparseLabels }),
    /selectedIds requires selection\.labels array/
  );
  assert.throws(
    () => selectedIds(revokedVal, { kind: 'set', labels: ['docA'] }),
    /Invalid label reference in selectedIds/
  );
  assert.throws(
    () =>
      frontierIds(built, {
        F_S: sparseLabels,
        F_O: [],
        F_Q: [],
        F_T: [],
        F_A: [],
      }),
    /frontierIds requires an array for F_S/
  );
});

test('materializeScenario single-reads spec getters so flipping documents/nodes/id cannot smuggle duplicates or Proxies', () => {
  const counts = { id: 0, documents: 0, nodes: 0, relations: 0, bindings: 0 };
  const validDocs = [{ label: 'docA', source: 'a.txt', text: 'alpha' }];
  const duplicateDocs = [
    { label: 'docA', source: 'a.txt', text: 'alpha' },
    { label: 'docA', source: 'b.txt', text: 'beta' },
  ];
  const { proxy: revokedArr, revoke } = Proxy.revocable([], {});
  revoke();

  const toctouSpec = { query: 'q', cases: [] };
  Object.defineProperty(toctouSpec, 'id', {
    enumerable: true,
    get() {
      counts.id += 1;
      return counts.id === 1 ? 'safe-once' : '../escape';
    },
  });
  Object.defineProperty(toctouSpec, 'documents', {
    enumerable: true,
    get() {
      counts.documents += 1;
      return counts.documents === 1 ? validDocs : duplicateDocs;
    },
  });
  Object.defineProperty(toctouSpec, 'nodes', {
    enumerable: true,
    get() {
      counts.nodes += 1;
      return counts.nodes === 1 ? ['n1'] : revokedArr;
    },
  });
  Object.defineProperty(toctouSpec, 'relations', {
    enumerable: true,
    get() {
      counts.relations += 1;
      return counts.relations === 1 ? [] : revokedArr;
    },
  });
  Object.defineProperty(toctouSpec, 'bindings', {
    enumerable: true,
    get() {
      counts.bindings += 1;
      return counts.bindings === 1
        ? [{ id: 'b1', nodeId: 'n1', evidence: 'docA', requirements: [] }]
        : revokedArr;
    },
  });

  const built = materializeScenario(toctouSpec);
  assert.deepEqual(counts, {
    id: 1,
    documents: 1,
    nodes: 1,
    relations: 1,
    bindings: 1,
  });
  assert.equal(built.image.objects.length, 1);
  assert.equal(built.graph.provenance.note, 'kar-sidecar:safe-once');
  assert.deepEqual(built.graph.nodes, [{ id: 'n1' }]);
});
