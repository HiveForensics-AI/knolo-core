import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  loadKnoloAiSdkConfigFile,
  parseKnoloAiSdkConfig,
} from '../dist/config.js';

const HASH = 'a'.repeat(64);
const ROOT = `sha256-${HASH}`;

function validConfig(root, overrides = {}) {
  return {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'docs',
        path: path.join(root, 'docs.v5'),
        sha256: HASH,
        stateRoot: ROOT,
        policyPath: path.join(root, 'policy.json'),
        agents: ['mcp'],
        principal: 'reader',
      },
    ],
    ...overrides,
  };
}

test('parseKnoloAiSdkConfig rejects dot-segment identifiers and duplicate mount IDs', () => {
  const root = path.resolve(os.tmpdir(), 'knolo-ai-sdk-test');

  for (const badId of ['.', '..']) {
    assert.throws(
      () => parseKnoloAiSdkConfig(validConfig(root, { agentId: badId })),
      /Identifier must not be/
    );
    const badMount = validConfig(root);
    badMount.mounts[0].id = badId;
    assert.throws(
      () => parseKnoloAiSdkConfig(badMount),
      /Identifier must not be/
    );
    const badAgents = validConfig(root);
    badAgents.mounts[0].agents = [badId];
    assert.throws(
      () => parseKnoloAiSdkConfig(badAgents),
      /Identifier must not be/
    );
  }

  const dup = validConfig(root);
  dup.mounts.push({ ...dup.mounts[0] });
  assert.throws(() => parseKnoloAiSdkConfig(dup), /Duplicate mount id: docs/);

  const ok = parseKnoloAiSdkConfig(validConfig(root));
  assert.equal(ok.agentId, 'mcp');
  assert.equal(ok.mounts[0].id, 'docs');
});

test('loadKnoloAiSdkConfigFile fails closed on invalid UTF-8 bytes', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-ai-sdk-utf8-'));
  try {
    const file = path.join(dir, 'knolo.json');
    await writeFile(file, Buffer.from([0x7b, 0xff, 0x7d]));
    await assert.rejects(
      () => loadKnoloAiSdkConfigFile(file),
      /not valid UTF-8/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
