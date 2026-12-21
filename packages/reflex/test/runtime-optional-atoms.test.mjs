import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexImageV1,
  openReflexSessionV1,
  selectReflexContextV1,
  verifyReflexSelectionReceiptV1,
} from '../dist/index.js';

const QUERY = 'account recovery';

function atom(key, body, conflicts = []) {
  return {
    schema: 'knolo.reflex.atom/v1',
    type: 'fact',
    key,
    scope: { namespace: 'support' },
    requires: [],
    conflicts,
    sourceIds: [],
    body,
  };
}

async function selectWith(optionalAtoms, config = {}) {
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      atom('support.recovery', { rule: 'account recovery needs proof' }),
      ...optionalAtoms,
    ],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.recovery.default',
        namespace: 'support',
        requiredAtomKeys: ['support.recovery'],
        optionalAtomKeys: optionalAtoms.map(({ key }) => key),
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  const session = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
    ...config,
  });
  const selection = selectReflexContextV1(session, QUERY);
  verifyReflexSelectionReceiptV1(session, selection.receipt, QUERY);
  return {
    disposition: selection.disposition,
    keys: selection.receipt.attemptedAtomIds.map(
      (atomId) => session.atoms.get(atomId).key
    ),
  };
}

test('skips a matching optional atom that does not fit the token budget', async () => {
  const optional = [
    atom('support.recovery-history', {
      detail: `account recovery ${'long history '.repeat(40)}`,
    }),
  ];
  assert.deepEqual(await selectWith(optional), {
    disposition: 'ready',
    keys: ['support.recovery', 'support.recovery-history'],
  });
  assert.deepEqual(await selectWith(optional, { maxInputTokens: 40 }), {
    disposition: 'ready',
    keys: ['support.recovery'],
  });
});

test('skips a matching optional atom that conflicts with the selection', async () => {
  assert.deepEqual(
    await selectWith([
      atom('support.phone-recovery', { rule: 'account recovery by phone' }, [
        'support.recovery',
      ]),
    ]),
    { disposition: 'ready', keys: ['support.recovery'] }
  );
});
