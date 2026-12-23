import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';

const nodeRequire = createRequire(import.meta.url);
const { Knolo } = nodeRequire('../dist/nodes/Knolo/Knolo.node.js');
const encoder = new TextEncoder();

test('n8n Knolo get reads stateRoot using the current item index rather than always index 0', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-n8n-index-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'n8n:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'n8n:reader',
        kind: 'chunk',
      },
    ],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Alpha policy text.'),
        meta: { namespace: 'support' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('Beta policy text.'),
        meta: { namespace: 'support' },
      },
    ],
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const sha256 = createHash('sha256').update(image.bytes).digest('hex');

  const seenIndices = [];
  const baseParams = {
    agentId: 'n8n-agent',
    mountId: 'image',
    imagePath,
    sha256,
    stateRoot: image.stateRoot,
    policyPath,
    principal: 'n8n:reader',
    auditDir: path.join(root, 'audit'),
    sourceRoots: '',
    builtAt: '',
    sourceDigest: '',
    grokHome: '',
    karGraphPath: '',
    karGraphSha256: '',
    operation: 'get',
    imageId: '',
  };
  const itemObjectIds = [image.objects[0].id, image.objects[1].id];
  const itemStateRoots = [image.stateRoot, 'sha256-' + '0'.repeat(64)];

  const ctx = {
    getInputData: () => [{ json: {} }, { json: {} }],
    getNode: () => ({ id: 'n1', name: 'Knolo' }),
    getWorkflow: () => ({ id: 'w1' }),
    getExecutionId: () => 'e1',
    continueOnFail: () => true,
    getNodeParameter(name, index) {
      if (name === 'objectId') return itemObjectIds[index];
      if (name === 'stateRoot') {
        seenIndices.push(index);
        return itemStateRoots[index];
      }
      return baseParams[name];
    },
  };

  const [rows] = await new Knolo().execute.call(ctx);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].json.stateRoot, image.stateRoot);
  assert.match(
    String(rows[1].json.error ?? ''),
    /state root|STATE_ROOT|mismatch/i
  );
  assert.ok(
    seenIndices.includes(1),
    'expected getNodeParameter("stateRoot", 1) to be called'
  );
});
