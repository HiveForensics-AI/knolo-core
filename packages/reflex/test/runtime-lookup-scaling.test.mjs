import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexImageV1,
  openReflexSessionV1,
  selectReflexContextV1,
  verifyReflexSelectionReceiptV1,
} from '../dist/index.js';

function makeLargeReflexFixture(numAtoms, numBundles) {
  const atoms = Array.from({ length: numAtoms }, (_, i) => ({
    schema: 'knolo.reflex.atom/v1',
    type: 'procedure',
    key: `support.atom-${String(i).padStart(4, '0')}`,
    scope: { namespace: 'support', requiredInputs: ['userId', 'tenantId'] },
    requires:
      i % 8 === 1 ? [`support.atom-${String(i - 1).padStart(4, '0')}`] : [],
    conflicts: [],
    sourceIds: [],
    body: {
      steps: [`Resolve billing escalation step ${i} for token_${i}.`],
    },
  }));
  const bundles = Array.from({ length: numBundles }, (_, b) => ({
    schema: 'knolo.reflex.bundle/v1',
    key: `support.bundle-${String(b).padStart(3, '0')}`,
    namespace: 'support',
    requiredAtomKeys: [
      `support.atom-${String(b * 4).padStart(4, '0')}`,
      `support.atom-${String(b * 4 + 1).padStart(4, '0')}`,
    ],
    optionalAtomKeys: [
      `support.atom-${String(b * 4 + 2).padStart(4, '0')}`,
      `support.atom-${String(b * 4 + 3).padStart(4, '0')}`,
    ],
    triggerMode: 'any',
    outputSchema: { type: 'object' },
    renderer: 'reflex-renderer-v1',
  }));
  return buildReflexImageV1({ namespace: 'support', atoms, bundles });
}

test('openReflexSessionV1 and selectReflexContextV1 scale cleanly on large images and produce replayable receipts', async () => {
  const built = makeLargeReflexFixture(300, 75);
  const session = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
    availableInputs: ['userId', 'tenantId'],
    topK: 16,
    maxContextAtoms: 8,
  });
  assert.equal(session.atoms.size, 300);
  assert.equal(session.bundles.size, 75);
  assert.equal(session.projections.size, 300);

  for (let q = 0; q < 10; q += 1) {
    const query = `billing escalation token_${q * 4}`;
    const selection = selectReflexContextV1(session, query);
    assert.equal(selection.disposition, 'ready');
    assert.ok(selection.selectedAtomIds.length >= 2);
    verifyReflexSelectionReceiptV1(session, selection.receipt, query);
    verifyReflexSelectionReceiptV1(selection.receipt, query, selection.context);
  }
});

test('selectReflexContextV1 preserves UTF-8 byte order for non-ASCII bundle keys and resolves key-based dependencies and conflicts', async () => {
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'procedure',
        key: 'support.base',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { steps: ['base escalation protocol'] },
      },
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'procedure',
        key: 'support.dep',
        scope: { namespace: 'support' },
        requires: ['support.base'],
        conflicts: [],
        sourceIds: [],
        body: { steps: ['dependent escalation protocol'] },
      },
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'procedure',
        key: 'support.conflict',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: ['support.base'],
        sourceIds: [],
        body: { steps: ['conflicting escalation protocol'] },
      },
    ],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.\u00e9-unicode-second',
        namespace: 'support',
        requiredAtomKeys: ['support.dep'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.z-ascii-first',
        namespace: 'support',
        requiredAtomKeys: ['support.base', 'support.conflict'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  const session = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
  });
  const selection = selectReflexContextV1(session, 'escalation protocol');
  assert.equal(selection.disposition, 'ready');
  assert.equal(selection.selectedAtomIds.length, 2);
  verifyReflexSelectionReceiptV1(
    session,
    selection.receipt,
    'escalation protocol'
  );
});
