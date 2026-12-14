import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { compileCegSource, createCegSource, diffCegGraphs } from '../dist/experimental/kar/authoring/index.js';

const encoder = new TextEncoder();
const image = createKnowledgeImageV5({
  actor: 'ceg-diff-test',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: encoder.encode('Enterprise contracts cannot be cancelled.'),
      meta: { source: 'contract.md', namespace: 'legal' },
    },
  ],
});

// Every binding sits on the same slot: concept "cancel", evidence "clause".
function sidecar(bindings) {
  let builder = createCegSource()
    .concept('contract', { label: 'Enterprise contract' })
    .concept('cancel', { label: 'Cancellation' })
    .evidence('clause', { source: 'contract.md', namespace: 'legal' })
    .relation('contract', 'prohibits', 'cancel');
  for (const binding of bindings) builder = builder.bind('cancel', { evidence: 'clause', ...binding });
  for (const requirement of new Set(bindings.flatMap((binding) => binding.requirements))) {
    builder = builder.requirement(requirement);
  }
  const built = builder.build();
  assert.deepEqual(built.diagnostics, []);
  const compiled = compileCegSource({ source: built.source, image: image.bytes });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  return compiled.sidecar;
}

function changes(diff) {
  assert.equal(diff.ok, true);
  return { authority: diff.authority, validity: diff.validity, requirements: diff.requirements };
}

test('two bindings merged into one on the same slot are not reported as two changes', () => {
  const before = sidecar([
    { requirements: ['a'], authority: 80, validFrom: '2026-01-01' },
    { requirements: ['b'], authority: 70 },
  ]);
  const after = sidecar([{ requirements: ['c'], authority: 90, validUntil: '2026-12-31' }]);
  const diff = diffCegGraphs(before, after);
  // On main the one added binding was paired with both removed ones.
  assert.deepEqual(changes(diff), { authority: [], validity: [], requirements: [] });
  assert.equal(diff.bindings.removed.length, 2);
  assert.equal(diff.bindings.added.length, 1);
});

test('one binding split into two is still not paired', () => {
  const before = sidecar([{ requirements: ['c'], authority: 90 }]);
  const after = sidecar([
    { requirements: ['a'], authority: 80 },
    { requirements: ['b'], authority: 70 },
  ]);
  const diff = diffCegGraphs(before, after);
  assert.deepEqual(changes(diff), { authority: [], validity: [], requirements: [] });
  assert.equal(diff.bindings.removed.length, 1);
  assert.equal(diff.bindings.added.length, 2);
});

test('a one-to-one edit on a slot is still reported once', () => {
  const before = sidecar([{ requirements: ['a'], authority: 80, validFrom: '2026-01-01' }]);
  const after = sidecar([{ requirements: ['b'], authority: 50, validUntil: '2026-12-31' }]);
  const diff = changes(diffCegGraphs(before, after));
  assert.equal(diff.authority.length, 1);
  assert.equal(diff.authority[0].before, 80);
  assert.equal(diff.authority[0].after, 50);
  assert.equal(diff.validity.length, 1);
  assert.deepEqual(diff.validity[0].before, { validFrom: '2026-01-01', validUntil: null });
  assert.deepEqual(diff.validity[0].after, { validFrom: null, validUntil: '2026-12-31' });
  assert.equal(diff.requirements.length, 1);
  assert.deepEqual(diff.requirements[0].before, ['a']);
  assert.deepEqual(diff.requirements[0].after, ['b']);
});

test('an unchanged binding on the slot does not block pairing the edited one', () => {
  const kept = { requirements: ['a'], authority: 80 };
  const before = sidecar([kept, { requirements: ['b'], authority: 70 }]);
  const after = sidecar([kept, { requirements: ['b'], authority: 60 }]);
  const diff = changes(diffCegGraphs(before, after));
  assert.equal(diff.authority.length, 1);
  assert.equal(diff.authority[0].before, 70);
  assert.equal(diff.authority[0].after, 60);
  assert.deepEqual(diff.requirements, []);
  assert.deepEqual(changes(diffCegGraphs(before, before)), { authority: [], validity: [], requirements: [] });
});
