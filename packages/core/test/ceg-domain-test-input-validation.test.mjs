import assert from 'node:assert/strict';
import test from 'node:test';
import * as authoring from '../dist/experimental/kar/authoring/index.js';

function makeMinimalPack() {
  const interpreted = authoring.interpretDomainPack({
    format: 'ceg-domain-1',
    id: 'test-contracts',
    version: '1',
    conceptKinds: [{ id: 'clause', label: 'Clause' }],
    concepts: [
      {
        name: 'termination',
        kind: 'clause',
        label: 'Termination',
        phrases: ['may terminate'],
      },
    ],
    relations: [],
    rules: [],
    planTemplates: {},
  });
  assert.equal(
    interpreted.ok,
    true,
    interpreted.ok ? '' : JSON.stringify(interpreted.diagnostics)
  );
  return interpreted.pack;
}

test('testDomainFixtures validates pack, dense fixtures, documents, and meta fail-fast', () => {
  const pack = makeMinimalPack();
  const baseDocuments = [
    {
      source: 'agreement.md',
      text: 'Either party may terminate this agreement with notice.',
    },
  ];

  assert.throws(() => authoring.testDomainFixtures(null, []), TypeError);
  assert.throws(
    () => authoring.testDomainFixtures({ id: '', rules: [] }, []),
    TypeError
  );
  assert.throws(
    () => authoring.testDomainFixtures(pack, 'not-array'),
    TypeError
  );

  const sparse = [];
  sparse.length = 1;
  assert.throws(() => authoring.testDomainFixtures(pack, sparse), TypeError);
  assert.throws(
    () => authoring.testDomainFixtures(pack, [{ id: '   ', documents: [] }]),
    TypeError
  );
  assert.throws(
    () =>
      authoring.testDomainFixtures(pack, [
        { id: 'bad-doc', documents: [{ source: 'a.md', text: 123 }] },
      ]),
    TypeError
  );
  assert.throws(
    () =>
      authoring.testDomainFixtures(pack, [
        {
          id: 'bad-meta',
          documents: [{ source: 'a.md', text: 'hello', meta: { num: 42 } }],
        },
      ]),
    TypeError
  );

  // Prototype-inherited objects, built-in exotics (including prototype-stripped Error), and revoked Proxies must fail closed.
  const inheritedFixture = Object.assign(
    Object.create({ expect: { concepts: ['ghost_concept'] } }),
    { id: 'inherited-expect', documents: baseDocuments }
  );
  assert.throws(
    () => authoring.testDomainFixtures(pack, [inheritedFixture]),
    TypeError
  );

  const strippedError = Object.assign(
    Object.setPrototypeOf(new Error('boom'), Object.prototype),
    { id: 'err-fixture', documents: baseDocuments }
  );
  const nullProtoError = Object.assign(
    Object.setPrototypeOf(new Error('boom-null'), null),
    { id: 'err-null-fixture', documents: baseDocuments }
  );
  const strippedDate = Object.assign(
    Object.setPrototypeOf(new Date(), Object.prototype),
    { id: 'date-fixture', documents: baseDocuments }
  );
  const strippedMap = Object.assign(
    Object.setPrototypeOf(new Map(), Object.prototype),
    { id: 'map-fixture', documents: baseDocuments }
  );
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    { id: 'wr-fixture', documents: baseDocuments }
  );
  const argsObj = Object.assign(
    (function () {
      return arguments;
    })(),
    { id: 'args-fixture', documents: baseDocuments }
  );
  const revoked = Proxy.revocable(
    { id: 'revoked', documents: baseDocuments },
    {}
  );
  revoked.revoke();

  for (const exotic of [
    new Date(),
    new Map(),
    new Error('raw'),
    strippedError,
    nullProtoError,
    strippedDate,
    strippedMap,
    strippedWeakRef,
    argsObj,
    revoked.proxy,
  ]) {
    assert.throws(
      () => authoring.testDomainFixtures(pack, [exotic]),
      TypeError
    );
    assert.throws(() => authoring.testDomainFixtures(exotic, []), TypeError);
  }

  // Plain null-prototype record (not an exotic built-in) remains accepted.
  const nullProtoFixture = Object.assign(Object.create(null), {
    id: 'null-proto-ok',
    documents: baseDocuments,
  });
  assert.equal(authoring.testDomainFixtures(pack, [nullProtoFixture]).ok, true);

  // Malformed expect subfields report explicit fixture failures rather than throwing.
  const badExpectReport = authoring.testDomainFixtures(pack, [
    {
      id: 'bad-expect-fields',
      documents: baseDocuments,
      expect: { concepts: 'not-an-array', kar: { template: 123 } },
    },
  ]);
  assert.equal(badExpectReport.ok, false);
  assert.match(badExpectReport.fixtures[0].message, /invalid expect\.concepts/);
  assert.match(badExpectReport.fixtures[0].message, /invalid expect\.kar/);

  assert.throws(() => authoring.renderDomainTest(null), TypeError);
  assert.throws(() => authoring.renderDomainTest({ ok: true }), TypeError);
});
