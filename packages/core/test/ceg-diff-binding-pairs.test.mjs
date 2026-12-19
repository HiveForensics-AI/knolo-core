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

// Every binding cites evidence "clause". It sits on concept "cancel" unless it
// names another concept, so a slot is one concept with that evidence.
function sidecar(bindings) {
  let builder = createCegSource()
    .concept('contract', { label: 'Enterprise contract' })
    .concept('cancel', { label: 'Cancellation' })
    .evidence('clause', { source: 'contract.md', namespace: 'legal' })
    .relation('contract', 'prohibits', 'cancel');
  for (const { concept = 'cancel', ...binding } of bindings) builder = builder.bind(concept, { evidence: 'clause', ...binding });
  for (const requirement of new Set(bindings.flatMap((binding) => binding.requirements))) {
    builder = builder.requirement(requirement);
  }
  const built = builder.build();
  assert.deepEqual(built.diagnostics, []);
  const compiled = compileCegSource({ source: built.source, image: image.bytes });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  return compiled.sidecar;
}

// A reported change names the one removed and the one added binding of its slot.
function assertPairs(change, removed, added) {
  assert.equal(change.beforeId, removed.id);
  assert.equal(change.afterId, added.id);
  assert.equal(change.nodeId, removed.nodeId);
  assert.equal(change.nodeId, added.nodeId);
  assert.equal(change.evidenceId, removed.evidenceId);
  assert.equal(change.evidenceId, added.evidenceId);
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
  const full = diffCegGraphs(before, after);
  const diff = changes(full);
  assert.equal(full.bindings.removed.length, 1);
  assert.equal(full.bindings.added.length, 1);
  for (const change of [...diff.authority, ...diff.validity, ...diff.requirements]) {
    assertPairs(change, full.bindings.removed[0], full.bindings.added[0]);
  }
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
  const full = diffCegGraphs(before, after);
  const diff = changes(full);
  assert.equal(diff.authority.length, 1);
  assert.equal(diff.authority[0].before, 70);
  assert.equal(diff.authority[0].after, 60);
  assert.deepEqual(diff.validity, []);
  assert.deepEqual(diff.requirements, []);
  // Only the edited binding is removed and added; the kept one is not.
  assert.equal(full.bindings.removed.length, 1);
  assert.equal(full.bindings.added.length, 1);
  assert.equal(full.bindings.removed[0].authority, 70);
  assert.equal(full.bindings.added[0].authority, 60);
  assertPairs(diff.authority[0], full.bindings.removed[0], full.bindings.added[0]);
  const self = diffCegGraphs(before, before);
  assert.deepEqual(changes(self), { authority: [], validity: [], requirements: [] });
  assert.deepEqual(self.bindings, { added: [], removed: [] });
});

test('two bindings replaced by two on the same slot are not paired', () => {
  const before = sidecar([
    { requirements: ['a'], authority: 80 },
    { requirements: ['b'], authority: 70 },
  ]);
  const after = sidecar([
    { requirements: ['a'], authority: 60 },
    { requirements: ['b'], authority: 50 },
  ]);
  const diff = diffCegGraphs(before, after);
  assert.deepEqual(changes(diff), { authority: [], validity: [], requirements: [] });
  assert.equal(diff.bindings.removed.length, 2);
  assert.equal(diff.bindings.added.length, 2);
});

test('a merge on one slot does not stop a one-to-one edit on another slot', () => {
  const before = sidecar([
    { requirements: ['a'], authority: 80 },
    { requirements: ['b'], authority: 70 },
    { concept: 'contract', requirements: ['c'], authority: 40 },
  ]);
  const after = sidecar([
    { requirements: ['a'], authority: 90 },
    { concept: 'contract', requirements: ['c'], authority: 45 },
  ]);
  const diff = diffCegGraphs(before, after);
  assert.equal(diff.ok, true);
  assert.equal(diff.bindings.removed.length, 3);
  assert.equal(diff.bindings.added.length, 2);
  const contractBefore = diff.bindings.removed.filter((binding) => binding.authority === 40);
  const contractAfter = diff.bindings.added.filter((binding) => binding.authority === 45);
  assert.equal(contractBefore.length, 1);
  assert.equal(contractAfter.length, 1);
  // Only the contract slot is reported; on main the cancel slot added two more.
  assert.equal(diff.authority.length, 1);
  assertPairs(diff.authority[0], contractBefore[0], contractAfter[0]);
  assert.equal(diff.authority[0].before, 40);
  assert.equal(diff.authority[0].after, 45);
  assert.deepEqual(diff.validity, []);
  assert.deepEqual(diff.requirements, []);
});
