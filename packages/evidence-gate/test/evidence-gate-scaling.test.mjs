import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  evaluateEvidenceGateV1,
  evidenceSourceDigestV1,
  explainEvidenceGateV1,
  verifyEvidenceGateV1,
} from '../dist/index.js';

const enc = new TextEncoder();

function makeLargeGateFixture(numObjs, numClaims, refsPerClaim) {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
  const payloadText =
    'Refunds are available within 30 days of purchase. ' +
    'Statutory compliance terms. '.repeat(80);
  const objects = Array.from({ length: numObjs }, (_, i) => ({
    kind: 'chunk',
    bytes: enc.encode(`Doc #${i}: ${payloadText}`),
    meta: { validFrom: '2025-01-01', validUntil: '2028-01-01' },
  }));
  const image = createKnowledgeImageV5({ policy, objects });
  const digests = new Map();
  for (let i = 0; i < 10; i += 1) {
    const idx = Math.floor((i * (numObjs - 1)) / 9);
    const obj = image.objects[idx];
    digests.set(obj.id, evidenceSourceDigestV1(image, obj.id));
  }
  const cited = [...digests.keys()];
  const claims = Array.from({ length: numClaims }, (_, c) => ({
    id: `claim-${c}`,
    text: `Customer claim ${c} regarding refund policy compliance.`,
    modality: 'fact',
    evidence: Array.from({ length: refsPerClaim }, (_, r) => {
      const objectId = cited[(c + r) % cited.length];
      return {
        objectId,
        sourceDigest: digests.get(objectId),
        start: r * 2,
        end: r * 2 + 24,
        relation: 'supports',
      };
    }),
  }));
  return {
    image,
    claims,
    policy: {
      knowledge: policy,
      asOf: '2026-06-01',
      onConflict: 'contested',
      requireEvidenceFor: ['fact', 'instruction', 'calculation'],
    },
    principal: 'support-agent',
  };
}

test('evaluateEvidenceGateV1, verifyEvidenceGateV1, and explainEvidenceGateV1 scale cleanly across thousands of references', () => {
  const req = makeLargeGateFixture(300, 150, 15);
  const result = evaluateEvidenceGateV1(req);
  assert.equal(result.overall, 'supported');
  assert.equal(result.claims.length, 150);
  verifyEvidenceGateV1(result, req);

  const explanation = explainEvidenceGateV1(result, req);
  assert.equal(explanation.overall, 'supported');
  assert.equal(explanation.claims.length, 150);
  assert.equal(explanation.claims[0].evidence.length, 15);
  assert.ok(explanation.claims[0].evidence[0].text.startsWith('Doc #'));
});

test('cached source digests and indexed object lookups still reject mismatched digests and unknown objects', () => {
  const req = makeLargeGateFixture(20, 4, 3);
  const badDigest = structuredClone(req);
  badDigest.image = req.image;
  badDigest.claims[2].evidence[1].sourceDigest = `sha256-${'0'.repeat(64)}`;
  assert.throws(
    () => evaluateEvidenceGateV1(badDigest),
    /source digest mismatch/
  );

  const badObj = structuredClone(req);
  badObj.image = req.image;
  badObj.claims[1].evidence[0].objectId = `sha256-${'f'.repeat(64)}`;
  assert.throws(
    () => evaluateEvidenceGateV1(badObj),
    /references unknown object/
  );
});
