import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { apply, inject, name } from '../index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const demoImage = path.join(repoRoot, 'examples', 'glama', 'demo.v5');
const demoPolicy = path.join(repoRoot, 'examples', 'glama', 'policy.json');

test('DSH Host registration and execution', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'dsh-knolo-host-test-'));
  try {
    const auditDir = path.join(tempDir, 'audit');
    await mkdir(auditDir);
    const configPath = path.join(tempDir, 'knolo-mcp.json');
    await writeFile(configPath, JSON.stringify({
      agentId: 'dsh-test',
      auditDir,
      mounts: [{
        id: 'glama-demo',
        path: demoImage,
        sha256: '69623ebe0cc8b4b8d70467009c5e7ba7bb3251e483c6c062cf5af7f4a752d558',
        stateRoot: 'sha256-84747c00bf81dd61100b611bcd7fd6d19587146ba47db0bc3f31fe95a7b01f1e',
        policyPath: demoPolicy,
        agents: ['dsh-test'],
        principal: 'mcp:reader',
      }],
    }));

    assert.equal(name, 'dsh-knolo');
    assert.deepEqual(inject, ['tools']);
    const registered = [];
    let disposed = false;
    const ctx = {
      tools: {
        register(tool) {
          registered.push(tool);
          return () => {};
        },
      },
      effect(create, _label) {
        const cleanup = create();
        return () => {
          disposed = true;
          cleanup();
        };
      },
    };
    apply(ctx, { configPath });
    assert.equal(disposed, false);
    assert.deepEqual(registered.map((tool) => tool.name), [
      'knolo_status',
      'knolo_search',
      'knolo_get',
      'knolo_verify',
      'knolo_receipt_cite',
    ]);
    const exec = { signal: new AbortController().signal };
    const searchTool = registered.find((tool) => tool.name === 'knolo_search');
    const statusTool = registered.find((tool) => tool.name === 'knolo_status');
    const status = await statusTool.execute({}, exec);
    assert.equal(status.mounts[0].imageId, 'glama-demo');
    const search = await searchTool.execute({ query: 'Knowledge Image', limit: 1 }, exec);
    assert.equal(search.hits.length, 1);
    assert.equal(typeof search.hits[0].objectId, 'string');
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
