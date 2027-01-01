import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { DEFAULT_MAX_HITS } from '@knolo/tools';

const nodeRequire = createRequire(import.meta.url);
const { Knolo } = nodeRequire('../dist/nodes/Knolo/Knolo.node.js');

async function searchParameters(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-n8n-limit-'));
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
    ],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: Array.from({ length: 12 }, (_, index) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(`refund rule number ${index}`),
      meta: {},
    })),
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  return {
    operation: 'search',
    agentId: 'n8n',
    mountId: 'image',
    imagePath,
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    policyPath,
    auditDir: path.join(root, 'audit'),
    principal: 'n8n:reader',
    grokHome: '',
    builtAt: '',
    sourceDigest: '',
    sourceRoots: '',
    karGraphPath: '',
    karGraphSha256: '',
    query: 'refund',
    limit: 0,
  };
}

async function search(parameters) {
  const context = {
    getInputData: () => [{ json: {} }],
    getNode: () => ({
      id: 'knolo',
      name: 'Knolo',
      type: 'n8n-nodes-knolo.knolo',
      typeVersion: 1,
      position: [0, 0],
      parameters,
    }),
    getNodeParameter(name) {
      if (!Object.hasOwn(parameters, name)) {
        throw new Error(`unexpected parameter ${name}`);
      }
      return parameters[name];
    },
    continueOnFail: () => false,
  };
  const [output] = await new Knolo().execute.call(context);
  return output[0].json;
}

test('a limit above the service maximum is lowered instead of failing', async (t) => {
  const parameters = await searchParameters(t);
  assert.equal(DEFAULT_MAX_HITS, 8);
  for (const limit of [9, 20, 1000]) {
    const result = await search({ ...parameters, limit });
    assert.equal(result.hits.length, DEFAULT_MAX_HITS, `limit ${limit}`);
  }
  const smaller = await search({ ...parameters, limit: 3 });
  assert.equal(smaller.hits.length, 3);
  const omitted = await search({ ...parameters, limit: 0 });
  assert.equal(omitted.hits.length, DEFAULT_MAX_HITS);
});
