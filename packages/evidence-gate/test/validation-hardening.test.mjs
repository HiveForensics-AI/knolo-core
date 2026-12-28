import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  DEFAULT_EVIDENCE_GATE_LIMITS_V1,
  evidenceSourceDigestV1,
  evaluateEvidenceGateV1,
  explainEvidenceGateV1,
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

test('rejects evidence spans that slice through a UTF-8 code point or contain invalid UTF-8', () => {
  const knowledge = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
  const utf8Image = createKnowledgeImageV5({
    policy: knowledge,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('café'),
        meta: {},
      },
    ],
  });
  const utf8Object = utf8Image.objects[0];
  const splitRequest = {
    image: utf8Image,
    principal: 'support-agent',
    policy: {
      knowledge,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: [
      {
        id: 'claim-utf8-split',
        text: 'café',
        modality: 'fact',
        evidence: [
          {
            objectId: utf8Object.id,
            sourceDigest: evidenceSourceDigestV1(utf8Image, utf8Object.id),
            start: 0,
            end: 4,
            relation: 'supports',
          },
        ],
      },
    ],
  };
  assert.throws(
    () => evaluateEvidenceGateV1(splitRequest),
    /Evidence Gate span bytes must be valid UTF-8\./
  );

  // Valid full span still succeeds and explains cleanly.
  const validRequest = {
    ...splitRequest,
    claims: [
      {
        ...splitRequest.claims[0],
        evidence: [{ ...splitRequest.claims[0].evidence[0], end: 5 }],
      },
    ],
  };
  const okResult = evaluateEvidenceGateV1(validRequest);
  assert.equal(okResult.overall, 'supported');
  const explanation = explainEvidenceGateV1(okResult, validRequest);
  assert.equal(explanation.claims[0].evidence[0].text, 'café');

  // Arbitrary invalid UTF-8 byte sequence is also rejected before issuing a certificate.
  const rawImage = createKnowledgeImageV5({
    policy: knowledge,
    objects: [
      {
        kind: 'chunk',
        bytes: new Uint8Array([0xff, 0xfe, 0x61]),
        meta: {},
      },
    ],
  });
  const rawObject = rawImage.objects[0];
  const invalidRequest = {
    ...splitRequest,
    image: rawImage,
    claims: [
      {
        ...splitRequest.claims[0],
        id: 'claim-invalid-utf8',
        evidence: [
          {
            objectId: rawObject.id,
            sourceDigest: evidenceSourceDigestV1(rawImage, rawObject.id),
            start: 0,
            end: 2,
            relation: 'supports',
          },
        ],
      },
    ],
  };
  assert.throws(
    () => evaluateEvidenceGateV1(invalidRequest),
    /Evidence Gate span bytes must be valid UTF-8\./
  );
});
