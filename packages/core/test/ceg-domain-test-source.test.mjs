import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadDomainDirectory } from '../../cli/bin/kar-produce.mjs';
import * as authoring from '../dist/experimental/kar/authoring/index.js';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

test('testDomainFixtures preserves document.source over meta.source and reports unknown or duplicate binding sources', () => {
  const loaded = loadDomainDirectory(authoring, `${repo}/domains/contracts`);
  assert.equal(loaded.ok, true);
  const { pack } = loaded;

  // Use a real fixture from the contracts domain pack with expect.bindings.
  const baseFixture = loaded.fixtures.find(
    (f) => f.expect?.bindings && f.expect.bindings.length > 0 && f.documents.length > 0
  );
  assert.ok(baseFixture);

  // document.meta.source must not overwrite document.source when resolving expect.bindings.
  const overridden = authoring.testDomainFixtures(pack, [
    {
      ...baseFixture,
      id: 'meta-source-override',
      documents: baseFixture.documents.map((doc, idx) =>
        idx === 0 ? { ...doc, meta: { ...(doc.meta ?? {}), source: 'clobbered.md' } } : doc
      ),
    },
  ]);
  assert.equal(overridden.ok, true, overridden.fixtures[0]?.message);

  // Unknown expect.bindings[].source must fail with an explicit unknown binding source message.
  const unknown = authoring.testDomainFixtures(pack, [
    {
      ...baseFixture,
      id: 'unknown-source',
      expect: {
        bindings: [
          { ...baseFixture.expect.bindings[0], source: 'missing-doc.md' },
        ],
      },
    },
  ]);
  assert.equal(unknown.ok, false);
  assert.match(unknown.fixtures[0].message, /unknown binding source missing-doc\.md/);

  // Duplicate document sources referenced by expect.bindings must fail explicitly as ambiguous.
  const targetSource = baseFixture.expect.bindings[0].source;
  const dup = authoring.testDomainFixtures(pack, [
    {
      ...baseFixture,
      id: 'duplicate-source',
      documents: [
        ...baseFixture.documents,
        { source: targetSource, text: 'Duplicate source document without matching clauses.' },
      ],
    },
  ]);
  assert.equal(dup.ok, false);
  assert.match(dup.fixtures[0].message, new RegExp(`ambiguous binding source ${targetSource.replace('.', '\\.')}`));
});
