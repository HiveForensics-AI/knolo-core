import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadDomainDirectory } from '../../cli/bin/kar-produce.mjs';
import * as authoring from '../dist/experimental/kar/authoring/index.js';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

test('testDomainFixtures validates pack, dense fixtures, documents, and meta fail-fast', () => {
  const loaded = loadDomainDirectory(authoring, `${repo}/domains/contracts`);
  assert.equal(loaded.ok, true);
  const { pack, fixtures } = loaded;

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
  const baseFixture = fixtures[0];
  const inheritedFixture = Object.assign(
    Object.create({ expect: { concepts: ['ghost_concept'] } }),
    { id: 'inherited-expect', documents: baseFixture.documents }
  );
  const inheritedReport = authoring.testDomainFixtures(pack, [inheritedFixture]);
  assert.equal(inheritedReport.ok, true);

  // Malformed expect subfields report explicit fixture failures rather than throwing.
  const badExpectReport = authoring.testDomainFixtures(pack, [
    {
      id: 'bad-expect-fields',
      documents: baseFixture.documents,
      expect: { concepts: 'not-an-array', kar: { template: 123 } },
    },
  ]);
  assert.equal(badExpectReport.ok, false);
  assert.match(badExpectReport.fixtures[0].message, /invalid expect\.concepts/);
  assert.match(badExpectReport.fixtures[0].message, /invalid expect\.kar/);

  assert.throws(() => authoring.renderDomainTest(null), TypeError);
  assert.throws(() => authoring.renderDomainTest({ ok: true }), TypeError);
});
