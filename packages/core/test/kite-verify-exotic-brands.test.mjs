import assert from 'node:assert/strict';
import test from 'node:test';
import * as core from '../dist/index.js';
import {
  createKiteSession,
  evaluateKiteSession,
  verifyKiteCertificate,
} from '../dist/kite/index.js';

test('verifyKiteCertificate rejects reparented exotic built-in inputs', async () => {
  const image = core.createKnowledgeImageV5({
    actor: 'kite-verify-exotic-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('The security policy forbids contractor access.\n'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const base = {
    image: image.bytes,
    contract: {
      format: 'knolo-kite-contract-1',
      question: 'Can contractor A access production?',
      obligations: [
        { id: 'policy', kind: 'authority', term: 'security policy' },
      ],
    },
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'contractor access',
      support: [],
      oppose: ['policy'],
      require: [],
      conflicts: [],
      completeness: [],
    },
  };
  const session = createKiteSession(base);
  const evaluated = await evaluateKiteSession(session);
  assert.ok(evaluated.certificate);

  const valid = await verifyKiteCertificate({
    ...base,
    certificate: evaluated.certificate,
  });
  assert.equal(valid.ok, true);

  for (const ctor of [() => new Date(), () => new Map(), () => new Set(), () => new RegExp('x')]) {
    const exotic = Object.assign(ctor(), base, {
      certificate: evaluated.certificate,
    });
    Object.setPrototypeOf(exotic, Object.prototype);
    const result = await verifyKiteCertificate(exotic);
    assert.equal(result.ok, false);
    assert.equal(result.code, 'KITE_CERTIFICATE_MISMATCH');
  }
});
