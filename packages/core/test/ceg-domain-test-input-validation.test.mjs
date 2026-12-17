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
    { source: 'agreement.md', text: 'Either party may terminate this agreement with notice.' },
  ];

  assert.throws(() => authoring.testDomainFixtures(null, []), TypeError);
  assert.throws(() => authoring.testDomainFixtures({ id: '', rules: [] }, []), TypeError);
  assert.throws(() => authoring.testDomainFixtures(pack, 'not-array'), TypeError);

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

  // Inherited expect properties must be ignored instead of failing fixtures.
  const inheritedFixture = Object.assign(
    Object.create({ expect: { concepts: ['ghost_concept'] } }),
    { id: 'inherited-expect', documents: baseDocuments }
  );
  const inheritedReport = authoring.testDomainFixtures(pack, [inheritedFixture]);
  assert.equal(inheritedReport.ok, true);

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
