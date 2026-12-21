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

test('rejects sparse arrays, negative zero, inherited fields, non-plain references, and timezone-less datetimes', () => {
  const { image, knowledge } = makeImage({ validFrom: '2026-01-01', authority: 0 });
  const base = makeRequest(image, knowledge);
  const validRef = base.claims[0].evidence[0];

  // 1. Sparse requireEvidenceFor, claims, and evidence arrays must fail validation cleanly.
  const sparseRequire = ['fact'];
  sparseRequire.length = 2;
  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        policy: { ...base.policy, requireEvidenceFor: sparseRequire },
      }),
    /requireEvidenceFor/
  );

  const sparseClaims = [base.claims[0]];
  sparseClaims.length = 2;
  assert.throws(
    () => evaluateEvidenceGateV1({ ...base, claims: sparseClaims }),
    /claims/
  );

  const sparseEvidence = [validRef];
  sparseEvidence.length = 2;
  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        claims: [{ ...base.claims[0], evidence: sparseEvidence }],
      }),
    /evidence/
  );

  // 2. Negative zero must be rejected in minAuthority and evidence span start.
  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        policy: { ...base.policy, minAuthority: -0 },
      }),
    /minAuthority/
  );
  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        claims: [
          {
            ...base.claims[0],
            evidence: [{ ...validRef, start: -0 }],
          },
        ],
      }),
    /span/
  );

  // 3. Inherited fields and non-plain (Array) references must be rejected.
  const inheritedPrincipal = Object.assign(
    Object.create({ principal: 'support-agent' }),
    { image, policy: base.policy, claims: base.claims }
  );
  assert.throws(
    () => evaluateEvidenceGateV1(inheritedPrincipal),
    /principal must be non-empty/
  );

  const inheritedPolicy = Object.assign(
    Object.create({ onConflict: 'contested', requireEvidenceFor: ['fact'] }),
    { knowledge }
  );
  assert.throws(
    () => evaluateEvidenceGateV1({ ...base, policy: inheritedPolicy }),
    /onConflict/
  );

  const inheritedAsOfPolicy = Object.assign(
    Object.create({ asOf: '2020-01-01' }),
    { knowledge, onConflict: 'contested', requireEvidenceFor: ['fact'] }
  );
  const resWithInheritedAsOf = evaluateEvidenceGateV1({
    ...base,
    policy: inheritedAsOfPolicy,
  });
  assert.equal(resWithInheritedAsOf.asOf, undefined);
  assert.equal(resWithInheritedAsOf.overall, 'supported');

  const arrayRef = Object.assign([], validRef);
  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        claims: [{ ...base.claims[0], evidence: [arrayRef] }],
      }),
    /evidence reference must be an object/
  );

  const inheritedRef = Object.create(validRef);
  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        claims: [{ ...base.claims[0], evidence: [inheritedRef] }],
      }),
    /objectId/
  );

  // 4. Timezone-less or non-ISO datetimes must fail closed (avoiding local-TZ drift).
  for (const badDateTime of [
    '2026-06-01T12:00:00',
    '2026-06-01T00:00:00 GMT',
    '2026-06-01T25:00:00Z',
    '2026-06-01T12:60:00Z',
    '2026-06-01T12:00:00+25:00',
  ]) {
    assert.throws(
      () =>
        evaluateEvidenceGateV1({
          ...base,
          policy: { ...base.policy, asOf: badDateTime },
        }),
      /asOf must be an ISO date/,
      `expected rejection for ${badDateTime}`
    );
  }

  // Valid explicit-offset ISO datetime must stay accepted.
  const okOffset = evaluateEvidenceGateV1({
    ...base,
    policy: { ...base.policy, asOf: '2026-06-01T12:00:00+02:00' },
  });
  assert.equal(okOffset.overall, 'supported');
});
