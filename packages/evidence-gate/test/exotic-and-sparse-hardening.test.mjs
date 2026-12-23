import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  evidenceSourceDigestV1,
  evaluateEvidenceGateV1,
} from '../dist/index.js';

const encoder = new TextEncoder();

test('evaluateEvidenceGateV1 rejects non-plain prototypes, exotic built-ins, and sparse arrays', () => {
  const knowledge = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'agent' }],
  };
  const image = createKnowledgeImageV5({
    policy: knowledge,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Refund within 30 days.'),
        meta: {},
      },
    ],
  });
  const object = image.objects[0];
  const ref = {
    objectId: object.id,
    sourceDigest: evidenceSourceDigestV1(image, object.id),
    start: 0,
    end: object.bytes.length,
    relation: 'supports',
  };
  const base = {
    image,
    principal: 'agent',
    policy: {
      knowledge,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: [
      {
        id: 'c1',
        text: 'Refund within 30 days.',
        modality: 'fact',
        evidence: [ref],
      },
    ],
  };

  assert.throws(
    () => evaluateEvidenceGateV1(new Map()),
    /request must be an object/
  );
  assert.throws(
    () => evaluateEvidenceGateV1({ ...base, limits: new Date() }),
    /limits must be an object/
  );
  assert.throws(
    () => evaluateEvidenceGateV1({ ...base, claims: [new RegExp('a')] }),
    /claim must be an object/
  );

  const sparseClaims = new Array(1);
  assert.throws(
    () => evaluateEvidenceGateV1({ ...base, claims: sparseClaims }),
    /claims must contain between 1/
  );

  const sparseEvidence = new Array(1);
  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        claims: [{ ...base.claims[0], evidence: sparseEvidence }],
      }),
    /exceeds the evidence limit/
  );

  const inheritedRef = Object.create(ref);
  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        claims: [{ ...base.claims[0], evidence: [inheritedRef] }],
      }),
    /objectId must be non-empty/
  );
});
