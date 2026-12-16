import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { evidenceSourceDigestV1 } from '../dist/index.js';
import { runEvidenceGate } from '../bin/evidence-gate.mjs';

test('evidence-gate CLI rejects invalid UTF-8 in request and result JSON files', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'evidence-gate-utf8-'));
  try {
    const policy = { version: 1, default: 'allow', rules: [] };
    const image = createKnowledgeImageV5({
      policy,
      objects: [
        { kind: 'chunk', bytes: new TextEncoder().encode('fact'), meta: {} },
      ],
    });
    const obj = image.objects[0];
    const imgPath = path.join(dir, 'knowledge.v5');
    writeFileSync(imgPath, image.bytes);

    const req = {
      principal: 'agent',
      policy: {
        knowledge: policy,
        onConflict: 'contested',
        requireEvidenceFor: ['fact'],
      },
      claims: [
        {
          id: 'c1',
          text: 'MARKER',
          modality: 'fact',
          evidence: [
            {
              objectId: obj.id,
              sourceDigest: evidenceSourceDigestV1(image, obj.id),
              start: 0,
              end: obj.bytes.length,
              relation: 'supports',
            },
          ],
        },
      ],
    };
    const reqPath = path.join(dir, 'request.json');
    const rawReq = Buffer.from(JSON.stringify(req), 'utf8');
    writeFileSync(reqPath, rawReq);

    const badReqPath = path.join(dir, 'bad-request.json');
    const badReq = Buffer.from(rawReq);
    badReq[badReq.indexOf('MARKER')] = 0xff;
    writeFileSync(badReqPath, badReq);
    assert.throws(
      () =>
        runEvidenceGate(['check', '--image', imgPath, '--request', badReqPath]),
      /valid UTF-8/i
    );

    const { value } = runEvidenceGate([
      'check',
      '--image',
      imgPath,
      '--request',
      reqPath,
    ]);
    const badResPath = path.join(dir, 'bad-result.json');
    const badRes = Buffer.from(JSON.stringify(value), 'utf8');
    badRes[badRes.indexOf('agent')] = 0xff;
    writeFileSync(badResPath, badRes);
    const explainArgs = [
      'explain',
      '--image',
      imgPath,
      '--request',
      reqPath,
      '--result',
      badResPath,
    ];
    assert.throws(() => runEvidenceGate(explainArgs), /valid UTF-8/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
