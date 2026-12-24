import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createCompositionAttestation,
  createCompositionRecord,
  verifyCompositionAttestation,
} from '../dist/composition/index.js';

test('verifyCompositionAttestation rejects non-record options and non-boolean flags', async () => {
  const image = createKnowledgeImageV5({
    actor: 'att-opts-test',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('composition attestation options'),
        meta: { path: 'a.md' },
      },
    ],
  });
  const { record } = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'image', kind: 'v5-image', bytes: image.bytes }],
  });
  const { attestation } = createCompositionAttestation({
    record,
    subject: { kind: 'composition', compositionRoot: record.compositionRoot },
    statement: 'mount',
  });

  const strippedDate = Object.setPrototypeOf(new Date(), Object.prototype);
  assert.equal((await verifyCompositionAttestation(attestation, null)).ok, false);
  assert.equal((await verifyCompositionAttestation(attestation, [])).ok, false);
  assert.equal(
    (await verifyCompositionAttestation(attestation, strippedDate)).ok,
    false
  );
  assert.equal(
    (await verifyCompositionAttestation(attestation, { checkSignature: 'false' }))
      .ok,
    false
  );
  assert.equal(
    (await verifyCompositionAttestation(attestation, { requireUsage: 1 })).ok,
    false
  );

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(
    (await verifyCompositionAttestation(attestation, revoked.proxy)).ok,
    false
  );
});
