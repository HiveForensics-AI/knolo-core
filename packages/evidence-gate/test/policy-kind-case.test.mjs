import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  evaluateEvidenceGateV1,
  evidenceSourceDigestV1,
} from '../dist/index.js';

const TEXT = 'The recovery phrase is kept in the blue safe.';

// The decision about one claim that cites one object of the given kind.
function decide(objectKind, knowledge) {
  const image = createKnowledgeImageV5({
    policy: knowledge,
    objects: [
      { kind: objectKind, bytes: new TextEncoder().encode(TEXT), meta: {} },
    ],
  });
  const [object] = image.objects;
  const { claims } = evaluateEvidenceGateV1({
    image,
    principal: 'support-agent',
    policy: {
      knowledge,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: [
      {
        id: 'safe',
        text: 'The recovery phrase is in the blue safe.',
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
  const refused = claims[0].reasons.includes(
    `evidence-not-authorized:${object.id}`
  );
  return refused ? 'refused' : claims[0].decision;
}

test('a rule applies to objects whose kind has capital letters', () => {
  for (const objectKind of ['Secret', 'SECRET', 'secret']) {
    for (const ruleKind of ['Secret', 'SECRET', 'secret']) {
      const rule = { action: 'read', kind: ruleKind };
      const label = `rule ${ruleKind}, object ${objectKind}`;
      const deny = {
        version: 1,
        default: 'allow',
        rules: [{ effect: 'deny', ...rule }],
      };
      const allow = {
        version: 1,
        default: 'deny',
        rules: [{ effect: 'allow', ...rule }],
      };
      assert.equal(decide(objectKind, deny), 'refused', label);
      assert.equal(decide(objectKind, allow), 'supported', label);
      assert.equal(decide('Note', deny), 'supported', label);
      assert.equal(decide('Note', allow), 'refused', label);
    }
  }
});
