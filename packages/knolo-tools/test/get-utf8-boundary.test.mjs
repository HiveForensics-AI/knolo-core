import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '../dist/index.js';

const encoder = new TextEncoder();
const principal = 'openclaw:utf8-agent';
const policy = {
  version: 1,
  default: 'deny',
  rules: [
    { effect: 'allow', action: 'query', principal, kind: 'chunk' },
    { effect: 'allow', action: 'read', principal, kind: 'chunk' },
  ],
};
const caller = { agentId: 'utf8-agent', sessionId: 's1' };

test('get reports QUERY_INVALID when caller byte range splits a valid UTF-8 character and keeps IMAGE_INVALID for corrupt UTF-8', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-utf8-'));
  try {
    const validText = '\u4f60\u597d\u4e16\u754c'; // 4 x 3-byte UTF-8 chars = 12 bytes
    const corruptBytes = new Uint8Array([0x61, 0xff, 0xfe, 0x62]);
    const image = createKnowledgeImageV5({
      policy,
      objects: [
        { kind: 'chunk', bytes: encoder.encode(validText), meta: {} },
        { kind: 'chunk', bytes: corruptBytes, meta: {} },
      ],
    });
    const imagePath = path.join(root, 'utf8.v5');
    const policyPath = path.join(root, 'policy.json');
    const auditDir = path.join(root, 'audit');
    await writeFile(imagePath, image.bytes);
    await writeFile(policyPath, JSON.stringify(policy));

    const baseConfig = {
      mounts: [
        {
          id: 'utf8',
          path: imagePath,
          sha256: createHash('sha256').update(image.bytes).digest('hex'),
          stateRoot: image.stateRoot,
          policyPath,
          agents: ['utf8-agent'],
          principal,
        },
      ],
      auditDir,
    };
    const service = await KnoloOpenClawService.create(baseConfig);
    const validId = image.objects[0].id;
    const corruptId = image.objects[1].id;

    // Splitting a valid 3-byte UTF-8 character at start=1 or end=2 is a caller QUERY_INVALID error, not IMAGE_INVALID.
    await assert.rejects(
      () =>
        service.get(
          {
            imageId: 'utf8',
            objectId: validId,
            stateRoot: image.stateRoot,
            start: 1,
            end: 6,
          },
          caller
        ),
      (err) => err?.code === 'QUERY_INVALID' && /UTF-8/i.test(err.message)
    );
    await assert.rejects(
      () =>
        service.get(
          {
            imageId: 'utf8',
            objectId: validId,
            stateRoot: image.stateRoot,
            start: 0,
            end: 2,
          },
          caller
        ),
      (err) => err?.code === 'QUERY_INVALID' && /UTF-8/i.test(err.message)
    );

    // Valid char-aligned slice succeeds.
    const okSlice = await service.get(
      {
        imageId: 'utf8',
        objectId: validId,
        stateRoot: image.stateRoot,
        start: 0,
        end: 6,
      },
      caller
    );
    assert.equal(okSlice.content, '\u4f60\u597d');

    // Splitting via start=1 while also capped by maxExcerptBytes still reports QUERY_INVALID.
    await service.reload({ ...baseConfig, maxExcerptBytes: 4 });
    await assert.rejects(
      () =>
        service.get(
          {
            imageId: 'utf8',
            objectId: validId,
            stateRoot: image.stateRoot,
            start: 1,
          },
          caller
        ),
      (err) => err?.code === 'QUERY_INVALID' && /UTF-8/i.test(err.message)
    );

    // maxExcerptBytes smaller than a single 3-byte UTF-8 char at offset 0 is QUERY_INVALID, not IMAGE_INVALID.
    await service.reload({ ...baseConfig, maxExcerptBytes: 2 });
    await assert.rejects(
      () =>
        service.get(
          { imageId: 'utf8', objectId: validId, stateRoot: image.stateRoot },
          caller
        ),
      (err) =>
        err?.code === 'QUERY_INVALID' &&
        /maxExcerptBytes|UTF-8/i.test(err.message)
    );

    // Corrupt non-UTF-8 image object still fails closed with IMAGE_INVALID.
    await service.reload({ ...baseConfig, maxExcerptBytes: 64 });
    await assert.rejects(
      () =>
        service.get(
          { imageId: 'utf8', objectId: corruptId, stateRoot: image.stateRoot },
          caller
        ),
      (err) =>
        err?.code === 'IMAGE_INVALID' && /not valid UTF-8/.test(err.message)
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
