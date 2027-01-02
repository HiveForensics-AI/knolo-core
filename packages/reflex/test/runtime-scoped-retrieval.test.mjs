import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexImageV1,
  openReflexSessionV1,
  selectReflexContextV1,
  verifyReflexSelectionReceiptV1,
} from '../dist/index.js';

function atom(key, scope, phrases) {
  return {
    schema: 'knolo.reflex.atom/v1',
    type: 'intent',
    key,
    scope: { namespace: 'support', ...scope },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { phrases },
  };
}

function bundle(key) {
  return {
    schema: 'knolo.reflex.bundle/v1',
    key: key + '.default',
    namespace: 'support',
    requiredAtomKeys: [key],
    triggerAtomKeys: [key],
    outputSchema: { type: 'object' },
    renderer: 'reflex-renderer-v1',
  };
}

for (const [name, unavailable, available] of [
  ['locale', { locale: 'fr' }, { locale: 'en' }],
  ['product version', { productVersion: 'v2' }, { productVersion: 'v1' }],
  [
    'required inputs',
    { requiredInputs: ['ticket'] },
    { requiredInputs: ['account'] },
  ],
]) {
  test(`out-of-scope ${name} projections cannot consume topK`, async () => {
    const inactiveKey = 'support.account-recovery-provider';
    const activeKey = 'support.recovery';
    const built = buildReflexImageV1({
      namespace: 'support',
      atoms: [
        atom(inactiveKey, unavailable, ['account recovery provider']),
        atom(activeKey, available, ['account recovery']),
      ],
      bundles: [bundle(inactiveKey), bundle(activeKey)],
    });
    const config = {
      namespace: 'support',
      locale: 'en',
      productVersion: 'v1',
      availableInputs: ['account'],
      topK: 1,
    };
    const broad = await openReflexSessionV1(built.image.bytes, {
      ...config,
      ...(name === 'required inputs'
        ? { availableInputs: ['ticket', 'account'] }
        : unavailable),
    });
    const query = 'account recovery provider';
    const winner = selectReflexContextV1(broad, query);
    assert.equal(winner.disposition, 'ready');
    assert.match(winner.context, /support\.account-recovery-provider/);

    const session = await openReflexSessionV1(built.image.bytes, config);
    const selection = selectReflexContextV1(session, query);
    assert.equal(selection.disposition, 'ready');
    assert.match(selection.context, /support\.recovery/);
    assert.equal(selection.receipt.candidateProjectionIds.length, 1);
    verifyReflexSelectionReceiptV1(session, selection.receipt, query);

    const noScope = await openReflexSessionV1(built.image.bytes, {
      namespace: 'support',
      topK: 1,
    });
    const absent = selectReflexContextV1(noScope, query);
    assert.equal(absent.disposition, 'no_applicable_bundle');
    assert.deepEqual(absent.receipt.candidateProjectionIds, []);
    verifyReflexSelectionReceiptV1(noScope, absent.receipt, query);
  });
}
