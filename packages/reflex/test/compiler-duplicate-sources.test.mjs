import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexImageV1,
  openReflexSessionV1,
  selectReflexContextV1,
  verifyReflexImageV1,
} from '../dist/index.js';

const encoder = new TextEncoder();
const policy = 'Never request a password.';

function input(sources, sourceIds = []) {
  return {
    namespace: 'support',
    sources,
    atoms: [
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'procedure',
        key: 'support.account-recovery',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds,
        body: { steps: ['Identify the account provider.'], mustNot: [policy] },
      },
    ],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.account-recovery.default',
        namespace: 'support',
        atomKeys: ['support.account-recovery'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  };
}

test('stores repeated identical sources once so the image verifies', async () => {
  const sourceId = buildReflexImageV1(
    input([{ bytes: encoder.encode(policy) }])
  ).manifest.sourceIds[0];
  const single = buildReflexImageV1(
    input([{ bytes: encoder.encode(policy) }], [sourceId])
  );
  const repeated = buildReflexImageV1(
    input(
      [{ bytes: encoder.encode(policy) }, { bytes: encoder.encode(policy) }],
      [sourceId]
    )
  );
  const verified = verifyReflexImageV1(repeated.image.bytes);
  assert.equal(verified.behaviorRoot, repeated.behaviorRoot);
  assert.deepEqual(repeated.manifest.sourceIds, [sourceId]);
  assert.deepEqual(repeated.image.bytes, single.image.bytes);
  assert.equal(repeated.behaviorRoot, single.behaviorRoot);
  const session = await openReflexSessionV1(repeated.image.bytes, {
    namespace: 'support',
  });
  assert.equal(
    selectReflexContextV1(session, 'account recovery provider').disposition,
    'ready'
  );
});

test('keeps sources that differ in bytes or metadata', () => {
  const result = buildReflexImageV1(
    input([
      { bytes: encoder.encode(policy) },
      { bytes: encoder.encode(policy), meta: { title: 'policy copy' } },
      { bytes: encoder.encode('Escalate locked accounts.') },
    ])
  );
  assert.equal(result.manifest.sourceIds.length, 3);
  assert.equal(new Set(result.manifest.sourceIds).size, 3);
  // Three sources, one atom, one bundle, one projection, and the manifest.
  assert.equal(verifyReflexImageV1(result.image.bytes).objects, 7);
});
