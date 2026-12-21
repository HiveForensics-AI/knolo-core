import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  evidenceSourceDigestV1,
  evaluateEvidenceGateV1,
} from '../dist/index.js';

function run(authority, minAuthority) {
  const knowledge = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
  const image = createKnowledgeImageV5({
    policy: knowledge,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Refunds are available within 30 days.'
        ),
        meta: { validUntil: '2027-01-01', authority },
      },
    ],
  });
  const object = image.objects[0];
  return evaluateEvidenceGateV1({
    image,
    principal: 'support-agent',
    policy: {
      knowledge,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
      minAuthority,
    },
    claims: [
      {
        id: 'claim-1',
        text: 'Refunds are available within 30 days.',
        modality: 'fact',
        evidence: [
          {
            objectId: object.id,
            sourceDigest: evidenceSourceDigestV1(image, object.id),
            start: 0,
            end: object.bytes.length,
            relation: 'supports',
          },
        ],
      },
    ],
  });
}

test('minAuthority accepts bigint authority and rejects lower or negative bigint', () => {
  assert.equal(run(3n, 3).claims[0].decision, 'supported');
  assert.equal(run(5n, 3).claims[0].decision, 'supported');
  assert.notEqual(run(2n, 3).claims[0].decision, 'supported');
  assert.notEqual(run(-5n, 0).claims[0].decision, 'supported');
});
