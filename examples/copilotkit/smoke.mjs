import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createKnowledgeImageV5 } from '../../packages/core/dist/index.js';
import { createKnoloCopilotTools } from './knolo-tools.mjs';

test('CopilotKit server tools mount a pinned V5 image, search with citations/receipts, get, and verify offline', async () => {
  const workDir = await mkdtemp(path.join(tmpdir(), 'knolo-copilotkit-'));
  try {
    const encoder = new TextEncoder();
    const policy = {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: 'copilot:reader',
          kind: 'chunk',
        },
        {
          effect: 'allow',
          action: 'read',
          principal: 'copilot:reader',
          kind: 'chunk',
        },
      ],
    };

    const image = createKnowledgeImageV5({
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode(
            'Annual enterprise refunds are available within 30 days.'
          ),
          meta: { namespace: 'support' },
        },
        {
          kind: 'chunk',
          bytes: encoder.encode(
            'CopilotKit React UIs render Knolo receipts alongside citations.'
          ),
          meta: { namespace: 'ui' },
        },
      ],
    });

    const imagePath = path.join(workDir, 'support.v5');
    const policyPath = path.join(workDir, 'policy.json');
    const auditDir = path.join(workDir, 'audit');
    const sha256 = createHash('sha256').update(image.bytes).digest('hex');

    await mkdir(auditDir, { recursive: true });
    await writeFile(imagePath, image.bytes);
    await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);

    const wrappedNames = [];
    const mockDefineTool = (def) => {
      assert.equal(typeof def.name, 'string');
      assert.equal(typeof def.description, 'string');
      assert.equal(typeof def.parameters?.safeParse, 'function');
      assert.equal(typeof def.execute, 'function');
      wrappedNames.push(def.name);
      return { ...def, kind: 'copilotkit-defineTool' };
    };

    const knolo = await createKnoloCopilotTools(
      {
        agentId: 'copilotkit',
        auditDir,
        mounts: [
          {
            id: 'support-pack',
            path: imagePath,
            sha256,
            stateRoot: image.stateRoot,
            policyPath,
            agents: ['copilotkit'],
            principal: 'copilot:reader',
          },
        ],
      },
      { defineTool: mockDefineTool }
    );

    assert.deepEqual(wrappedNames.sort(), [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]);

    const status = await knolo.byName.knolo_status.execute({});
    assert.equal(status.mounts?.[0]?.imageId, 'support-pack');
    assert.equal(status.mounts?.[0]?.stateRoot, image.stateRoot);

    const search = await knolo.byName.knolo_search.execute({
      query: 'enterprise refunds',
      limit: 4,
    });
    assert.equal(search.hits.length, 1);
    assert.equal(search.citations.length, 1);
    assert.match(search.citations[0].excerpt, /Annual enterprise refunds/);
    assert.match(search.citations[0].receiptId, /^qr_/);
    assert.equal(search.citations[0].stateRoot, image.stateRoot);

    const fetched = await knolo.byName.knolo_get.execute({
      imageId: search.citations[0].imageId,
      objectId: search.citations[0].objectId,
      stateRoot: search.citations[0].stateRoot,
    });
    assert.match(fetched.content, /Annual enterprise refunds/);

    const verified = await knolo.byName.knolo_verify.execute({
      imageId: 'support-pack',
    });
    assert.equal(verified.results?.[0]?.imageId, 'support-pack');
    assert.equal(verified.results?.[0]?.byteSha256, sha256);
    assert.equal(verified.results?.[0]?.stateRoot, image.stateRoot);
    assert.equal(verified.results?.[0]?.valid, true);

    await assert.rejects(
      () =>
        createKnoloCopilotTools({
          agentId: 'copilotkit',
          auditDir,
          mounts: [
            {
              id: 'support-pack',
              path: imagePath,
              sha256: '0'.repeat(64),
              stateRoot: image.stateRoot,
              policyPath,
              agents: ['copilotkit'],
              principal: 'copilot:reader',
            },
          ],
        }),
      (err) => err?.code === 'IMAGE_INVALID'
    );
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
});
