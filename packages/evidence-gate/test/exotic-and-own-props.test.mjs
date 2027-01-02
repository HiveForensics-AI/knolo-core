import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  evaluateEvidenceGateV1,
  evidenceSourceDigestV1,
  evidenceSpanTextV1,
  verifyEvidenceGateV1,
} from '../dist/index.js';

function makeImage() {
  const policy = {
    version: 1,
    default: 'allow',
    rules: [{ action: 'read', effect: 'allow' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Water boils at 100C at 1 atm.'),
        meta: { authority: 1 },
      },
    ],
  });
  return { image, policy, objectId: image.objects[0].id };
}

test('rejects exotic built-ins as request, policy, limits, references, and results', () => {
  const { image, policy, objectId } = makeImage();
  const digest = evidenceSourceDigestV1(image, objectId);

  assert.throws(() => evaluateEvidenceGateV1(new Date()), /request must be an object/i);
  assert.throws(() => evaluateEvidenceGateV1(new Map()), /request must be an object/i);
  assert.throws(
    () => evaluateEvidenceGateV1({ image, principal: 'agent:test', policy: new Map(), claims: [] }),
    /policy must be an object/i
  );
  assert.throws(
    () => evaluateEvidenceGateV1({
      image,
      principal: 'agent:test',
      policy: { knowledge: policy, onConflict: 'contested', requireEvidenceFor: ['fact'] },
      limits: new Set(),
      claims: [{ id: 'c1', text: 'Boiling point', modality: 'fact', evidence: [{ objectId, sourceDigest: digest, start: 0, end: 5, relation: 'supports' }] }],
    }),
    /limits must be an object/i
  );
  assert.throws(
    () => evaluateEvidenceGateV1({
      image,
      principal: 'agent:test',
      policy: { knowledge: policy, onConflict: 'contested', requireEvidenceFor: ['fact'], minAuthority: -0 },
      claims: [{ id: 'c1', text: 'Boiling point', modality: 'fact', evidence: [{ objectId, sourceDigest: digest, start: 0, end: 5, relation: 'supports' }] }],
    }),
    /minAuthority/i
  );
  const inheritedRef = Object.create({ objectId, sourceDigest: digest, start: 0, end: 5, relation: 'supports' });
  assert.throws(
    () => evaluateEvidenceGateV1({
      image,
      principal: 'agent:test',
      policy: { knowledge: policy, onConflict: 'contested', requireEvidenceFor: ['fact'] },
      claims: [{ id: 'c1', text: 'Boiling point', modality: 'fact', evidence: [inheritedRef] }],
    }),
    /objectId/i
  );
  assert.throws(
    () => verifyEvidenceGateV1(new Date(), { image, principal: 'a', policy: {}, claims: [] }),
    /Unsupported Evidence Gate result version/i
  );
});

test('evidenceSpanTextV1 rejects non-plain object or non-Uint8Array bytes', () => {
  assert.throws(() => evidenceSpanTextV1(null, 0, 1), /Uint8Array/i);
  assert.throws(() => evidenceSpanTextV1({ bytes: 'abc' }, 0, 1), /Uint8Array/i);
  assert.throws(() => evidenceSpanTextV1(Object.create({ bytes: new Uint8Array([65]) }), 0, 1), /Uint8Array/i);
});
