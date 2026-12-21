import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyHardConstraints,
  buildPack,
  mountPack,
  query,
  queryWithPlan,
} from '../dist/index.js';
import { parsePhrases } from '../dist/tokenize.js';

test('parsePhrases ignores empty and whitespace-only quoted segments without desyncing quotes', () => {
  assert.deepEqual(parsePhrases('""'), []);
  assert.deepEqual(parsePhrases('"   "'), []);
  assert.deepEqual(parsePhrases('release "  \t\n  " notes'), []);
  assert.deepEqual(parsePhrases('a "" b "" c'), []);
  assert.deepEqual(parsePhrases('"" "zero trust"'), [['zero', 'trust']]);
  assert.deepEqual(parsePhrases('"" release "zero trust"'), [['zero', 'trust']]);
  assert.deepEqual(parsePhrases('release "" "zero trust"'), [['zero', 'trust']]);
  assert.deepEqual(parsePhrases('“” "zero trust"'), [['zero', 'trust']]);
  assert.deepEqual(parsePhrases('“   ” "zero trust"'), [['zero', 'trust']]);
  assert.deepEqual(parsePhrases('"hello world"'), [['hello', 'world']]);
});

test('query and queryWithPlan ignore empty, whitespace-only, and punctuation-only quoted phrases', async () => {
  const bytes = await buildPack([
    { id: 'doc-a', text: 'release checklist for zero trust rollout' },
    { id: 'doc-b', text: 'release notes only' },
    { id: 'doc-c', text: 'unrelated archive entry' },
  ]);
  const pack = await mountPack({ src: bytes });

  for (const expr of ['release ""', 'release "   "', 'release "!!!"', 'release “   ”']) {
    const hits = query(pack, expr);
    assert.deepEqual(hits.map((h) => h.source).sort(), ['doc-a', 'doc-b'], `expected match for ${expr}`);

    const planned = queryWithPlan(pack, expr);
    assert.deepEqual(planned.plan.scope.requiredPhrases, []);
    assert.equal(planned.hits.length, 2);
  }

  // Empty quotes must not break quote pairing for subsequent required phrases.
  assert.equal(query(pack, 'release "" "missing phrase"').length, 0);
  const withLeadingEmpty = queryWithPlan(pack, '"" release "zero trust"');
  assert.deepEqual(withLeadingEmpty.plan.scope.requiredPhrases, [['zero', 'trust']]);
  assert.deepEqual(withLeadingEmpty.hits.map((h) => h.source), ['doc-a']);

  const withEmptyOpt = queryWithPlan(pack, 'release', {
    requirePhrases: ['', '   ', '!!!'],
  });
  assert.deepEqual(withEmptyOpt.plan.scope.requiredPhrases, []);
  assert.equal(withEmptyOpt.hits.length, 2);

  assert.equal(query(pack, '""').length, 0);
  assert.equal(query(pack, '"   "').length, 0);
  assert.equal(query(pack, '"!!!"').length, 0);
});

test('applyHardConstraints rejects empty or punctuation-only phrase arrays', async () => {
  const bytes = await buildPack([{ id: 'doc-a', text: 'release checklist' }]);
  const pack = await mountPack({ src: bytes });

  for (const phrase of [[], [''], ['   '], ['!!!']]) {
    const candidates = new Map([[0, { tf: new Map(), pos: new Map() }]]);
    applyHardConstraints(pack, candidates, { requiredPhrases: [phrase] });
    assert.equal(candidates.size, 0);
  }
});
