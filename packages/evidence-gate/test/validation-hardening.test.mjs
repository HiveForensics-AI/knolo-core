import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  DEFAULT_EVIDENCE_GATE_LIMITS_V1,
  evidenceSourceDigestV1,
  evaluateEvidenceGateV1,
  verifyEvidenceGateV1,
} from '../dist/index.js';

const encoder = new TextEncoder();

function makeImage(meta = { validUntil: '2027-01-01', authority: 5 }) {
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
        bytes: encoder.encode('Refunds are available within 30 days.'),
        meta,
      },
    ],
  });
  return { image, knowledge };
}

function makeRequest(image, knowledge, overrides = {}) {
  const object = image.objects[0];
  return {
    image,
    principal: 'support-agent',
    policy: {
      knowledge,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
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
    ...overrides,
  };
}

test('rejects malformed requests, policies, limits, blank principals, duplicate modalities, and inherited result versions', () => {
  const { image, knowledge } = makeImage();
  const base = makeRequest(image, knowledge);

  assert.throws(
    () => evaluateEvidenceGateV1(null),
    /request must be an object/
  );
  assert.throws(
    () => evaluateEvidenceGateV1({ ...base, policy: null }),
    /policy must be an object/
  );
  assert.throws(
    () => evaluateEvidenceGateV1({ ...base, principal: '   ' }),
    /principal must be non-empty/
  );
  assert.throws(
    () => evaluateEvidenceGateV1({ ...base, limits: [] }),
    /limits must be an object/
  );
  assert.throws(
    () => evaluateEvidenceGateV1({ ...base, limits: { extraLimit: 5 } }),
    /Unknown Evidence Gate limit/
  );
  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        policy: { ...base.policy, requireEvidenceFor: ['fact', 'fact'] },
      }),
    /unsupported or duplicate modality/
  );
  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        policy: { ...base.policy, asOf: 20260101 },
      }),
    /asOf must be an ISO date/
  );
  assert.throws(
    () => evaluateEvidenceGateV1({ ...base, claims: [null] }),
    /claim must be an object/
  );

  // Explicit undefined in Partial<limits> preserves defaults and ignores inherited prototype limits.
  const inheritedLimits = Object.assign(Object.create({ maxClaims: 1 }), {
    maxClaims: undefined,
  });
  const result = evaluateEvidenceGateV1({ ...base, limits: inheritedLimits });
  assert.deepEqual(result.limits, DEFAULT_EVIDENCE_GATE_LIMITS_V1);
  assert.equal(result.overall, 'supported');

  const inheritedResult = Object.create(result);
  assert.throws(
    () => verifyEvidenceGateV1(inheritedResult, base),
    /Unsupported Evidence Gate result version/
  );
});

test('fails closed on impossible calendar dates in object validFrom/validUntil metadata', () => {
  const { image, knowledge } = makeImage({
    validUntil: '2026-02-30',
  });
  const req = makeRequest(image, knowledge, {
    policy: {
      knowledge,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
      asOf: '2026-02-15',
    },
  });
  const result = evaluateEvidenceGateV1(req);
  assert.equal(result.claims[0].decision, 'unknown');
  assert.ok(
    result.claims[0].reasons.some((r) =>
      r.startsWith('evidence-not-applicable:')
    )
  );
});
