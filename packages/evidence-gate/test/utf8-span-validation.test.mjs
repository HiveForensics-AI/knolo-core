import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  evidenceSourceDigestV1,
  evaluateEvidenceGateV1,
  explainEvidenceGateV1,
  verifyEvidenceGateV1,
} from '../dist/index.js';

const encoder = new TextEncoder();
const binPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/evidence-gate.mjs'
);

function makeImage(objects, rules) {
  const knowledge = {
    version: 1,
    default: 'deny',
    rules: rules ?? [
      { effect: 'allow', action: 'read', principal: 'support-agent' },
    ],
  };
  const image = createKnowledgeImageV5({ policy: knowledge, objects });
  return { image, knowledge };
}

function objectByLabel(image, label) {
  const object = image.objects.find(
    (candidate) => candidate.meta?.label === label
  );
  assert.ok(object, `expected object with label ${label}`);
  return object;
}

function makeRequest(image, knowledge, evidence, principal = 'support-agent') {
  return {
    image,
    principal,
    policy: {
      knowledge,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: [
      {
        id: 'claim-utf8',
        text: 'UTF-8 span claim',
        modality: 'fact',
        evidence,
      },
    ],
  };
}

test('evaluateEvidenceGateV1 rejects mid-code-point UTF-8 spans so check and explain agree (#2326)', () => {
  const { image, knowledge } = makeImage([
    { kind: 'chunk', bytes: encoder.encode('café'), meta: { label: 'cafe' } },
    { kind: 'chunk', bytes: encoder.encode('知識'), meta: { label: 'cjk' } },
    { kind: 'chunk', bytes: encoder.encode('🚀ok'), meta: { label: 'emoji' } },
  ]);

  const invalidSpans = [
    ['cafe', 0, 4, '2-byte UTF-8 truncated at end'],
    ['cafe', 4, 5, '2-byte UTF-8 lone continuation byte'],
    ['cjk', 0, 2, '3-byte CJK character truncated'],
    ['cjk', 1, 3, '3-byte CJK trailing continuation bytes'],
    ['emoji', 0, 3, '4-byte emoji truncated'],
    ['emoji', 2, 6, '4-byte emoji sliced mid-sequence'],
  ];

  for (const [label, start, end, desc] of invalidSpans) {
    const object = objectByLabel(image, label);
    const req = makeRequest(image, knowledge, [
      {
        objectId: object.id,
        sourceDigest: evidenceSourceDigestV1(image, object.id),
        start,
        end,
        relation: 'supports',
      },
    ]);
    assert.throws(
      () => evaluateEvidenceGateV1(req),
      /Evidence Gate span bytes must be valid UTF-8./,
      `expected rejection for ${desc}`
    );
  }

  const validSpans = [
    ['cafe', 0, 5, 'café'],
    ['cjk', 0, 3, '知'],
    ['cjk', 3, 6, '識'],
    ['emoji', 0, 4, '🚀'],
    ['emoji', 0, 6, '🚀ok'],
  ];

  for (const [label, start, end, expectedText] of validSpans) {
    const object = objectByLabel(image, label);
    const req = makeRequest(image, knowledge, [
      {
        objectId: object.id,
        sourceDigest: evidenceSourceDigestV1(image, object.id),
        start,
        end,
        relation: 'supports',
      },
    ]);
    const result = evaluateEvidenceGateV1(req);
    assert.equal(result.overall, 'supported');
    verifyEvidenceGateV1(result, req);
    const explanation = explainEvidenceGateV1(result, req);
    assert.equal(explanation.claims[0].evidence[0].text, expectedText);
  }
});

test('evaluateEvidenceGateV1 rejects raw invalid UTF-8 bytes but accepts valid UTF-8 sub-spans', () => {
  const { image, knowledge } = makeImage([
    { kind: 'chunk', bytes: Uint8Array.from([0x61, 0xff, 0x62]), meta: {} },
  ]);
  const object = image.objects[0];
  const digest = evidenceSourceDigestV1(image, object.id);

  for (const [start, end] of [
    [0, 2],
    [1, 2],
    [1, 3],
    [0, 3],
  ]) {
    const req = makeRequest(image, knowledge, [
      {
        objectId: object.id,
        sourceDigest: digest,
        start,
        end,
        relation: 'supports',
      },
    ]);
    assert.throws(
      () => evaluateEvidenceGateV1(req),
      /Evidence Gate span bytes must be valid UTF-8./
    );
  }

  const validReq = makeRequest(image, knowledge, [
    {
      objectId: object.id,
      sourceDigest: digest,
      start: 0,
      end: 1,
      relation: 'supports',
    },
  ]);
  const result = evaluateEvidenceGateV1(validReq);
  assert.equal(result.overall, 'supported');
  const explanation = explainEvidenceGateV1(result, validReq);
  assert.equal(explanation.claims[0].evidence[0].text, 'a');
});

test('invalid UTF-8 spans fail closed across relations and unauthorized principals', () => {
  const { image, knowledge } = makeImage(
    [{ kind: 'chunk', bytes: encoder.encode('café'), meta: {} }],
    [{ effect: 'deny', action: 'read', principal: 'other-agent' }]
  );
  const object = image.objects[0];
  const digest = evidenceSourceDigestV1(image, object.id);

  for (const relation of ['supports', 'contradicts', 'qualifies']) {
    const req = makeRequest(
      image,
      knowledge,
      [
        {
          objectId: object.id,
          sourceDigest: digest,
          start: 0,
          end: 4,
          relation,
        },
      ],
      'other-agent'
    );
    assert.throws(
      () => evaluateEvidenceGateV1(req),
      /Evidence Gate span bytes must be valid UTF-8./
    );
  }
});

test('evidence-gate CLI check rejects invalid UTF-8 spans before emitting a certificate', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-eg-utf8-'));
  try {
    const { image, knowledge } = makeImage([
      { kind: 'chunk', bytes: encoder.encode('café'), meta: {} },
    ]);
    const object = image.objects[0];
    const imagePath = path.join(dir, 'image.knolo');
    const badReqPath = path.join(dir, 'bad-request.json');
    const goodReqPath = path.join(dir, 'good-request.json');
    const resultPath = path.join(dir, 'result.json');

    writeFileSync(imagePath, image.bytes);

    const basePayload = {
      principal: 'support-agent',
      policy: {
        knowledge,
        onConflict: 'contested',
        requireEvidenceFor: ['fact'],
      },
    };
    const digest = evidenceSourceDigestV1(image, object.id);

    writeFileSync(
      badReqPath,
      JSON.stringify({
        ...basePayload,
        claims: [
          {
            id: 'c-bad',
            text: 'café',
            modality: 'fact',
            evidence: [
              {
                objectId: object.id,
                sourceDigest: digest,
                start: 0,
                end: 4,
                relation: 'supports',
              },
            ],
          },
        ],
      })
    );

    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          [binPath, 'check', '--image', imagePath, '--request', badReqPath],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
        ),
      (err) => {
        assert.notEqual(err.status, 0);
        assert.match(
          String(err.stderr),
          /Evidence Gate span bytes must be valid UTF-8./
        );
        return true;
      }
    );

    writeFileSync(
      goodReqPath,
      JSON.stringify({
        ...basePayload,
        claims: [
          {
            id: 'c-good',
            text: 'café',
            modality: 'fact',
            evidence: [
              {
                objectId: object.id,
                sourceDigest: digest,
                start: 0,
                end: 5,
                relation: 'supports',
              },
            ],
          },
        ],
      })
    );

    execFileSync(
      process.execPath,
      [
        binPath,
        'check',
        '--image',
        imagePath,
        '--request',
        goodReqPath,
        '--out',
        resultPath,
      ],
      { encoding: 'utf8' }
    );
    const explained = JSON.parse(
      execFileSync(
        process.execPath,
        [
          binPath,
          'explain',
          '--image',
          imagePath,
          '--request',
          goodReqPath,
          '--result',
          resultPath,
        ],
        { encoding: 'utf8' }
      )
    );
    assert.equal(explained.overall, 'supported');
    assert.equal(explained.claims[0].evidence[0].text, 'café');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
