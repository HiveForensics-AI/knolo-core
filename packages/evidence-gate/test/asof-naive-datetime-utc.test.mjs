import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  evaluateEvidenceGateV1,
  evidenceSourceDigestV1,
} from '../dist/index.js';

const encoder = new TextEncoder();
const knowledge = {
  version: 1,
  default: 'deny',
  rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
};

function evaluate(asOf, meta) {
  const image = createKnowledgeImageV5({
    policy: knowledge,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Refunds are available within 30 days.'),
        meta,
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
      asOf,
    },
    claims: [
      {
        id: 'refund-window',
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

test('naive asOf date-times are read as UTC, not host-local time', () => {
  const previousTz = process.env.TZ;
  process.env.TZ = 'Asia/Shanghai';
  try {
    // Guard: this host really would read a naive date-time as UTC+8, so the
    // assertions below cannot pass by running in a UTC environment.
    assert.equal(
      new Date('2026-01-01T00:00:00').toISOString(),
      '2025-12-31T16:00:00.000Z'
    );
    const naive = evaluate('2026-01-01T00:00:00', {
      validFrom: '2026-01-01',
    });
    assert.equal(naive.claims[0].decision, 'supported');
    const explicitUtc = evaluate('2026-01-01T00:00:00Z', {
      validFrom: '2026-01-01',
    });
    assert.equal(explicitUtc.claims[0].decision, 'supported');
    assert.deepEqual(naive.claims, explicitUtc.claims);
    // A naive validFrom bound is UTC too: 08:00 naive is after a 00:00Z asOf.
    const notYetValid = evaluate('2026-01-01T00:00:00Z', {
      validFrom: '2026-01-01T08:00:00',
    });
    assert.equal(notYetValid.claims[0].decision, 'unknown');
    // Explicit offsets keep their meaning.
    const offset = evaluate('2026-01-01T08:00:00+08:00', {
      validFrom: '2026-01-01',
    });
    assert.equal(offset.claims[0].decision, 'supported');
  } finally {
    if (previousTz === undefined) delete process.env.TZ;
    else process.env.TZ = previousTz;
  }
});
