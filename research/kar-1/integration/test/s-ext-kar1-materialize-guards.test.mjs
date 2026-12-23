import assert from 'node:assert/strict';
import test from 'node:test';
import {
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
          bindings: [{ id: 'b1', nodeId: 'n1', evidence: 'missing-label', requirements: [] }],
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
    Object.assign(Object.setPrototypeOf(new FinalizationRegistry(() => {}), null), validSpec()),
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
