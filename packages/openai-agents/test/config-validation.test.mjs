import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  loadKnoloOpenAIAgentsConfigFile,
  parseKnoloOpenAIAgentsConfig,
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

test('parseKnoloOpenAIAgentsConfig rejects dot-segment identifiers and duplicate mount IDs', () => {
  const root = path.resolve(os.tmpdir(), 'knolo-openai-agents-test');

  for (const badId of ['.', '..']) {
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(validConfig(root, { agentId: badId })),
      /Identifier must not be/
    );
    const badMount = validConfig(root);
    badMount.mounts[0].id = badId;
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(badMount),
      /Identifier must not be/
    );
    const badAgents = validConfig(root);
    badAgents.mounts[0].agents = [badId];
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(badAgents),
      /Identifier must not be/
    );
  }

  const dup = validConfig(root);
  dup.mounts.push({ ...dup.mounts[0] });
  assert.throws(
    () => parseKnoloOpenAIAgentsConfig(dup),
    /Duplicate mount id: docs/
  );

  const ok = parseKnoloOpenAIAgentsConfig(validConfig(root));
  assert.equal(ok.agentId, 'mcp');
  assert.equal(ok.mounts[0].id, 'docs');
});

test('loadKnoloOpenAIAgentsConfigFile fails closed on invalid UTF-8 bytes', async () => {
  const dir = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-openai-agents-utf8-')
  );
  try {
    const file = path.join(dir, 'knolo.json');
    await writeFile(file, Buffer.from([0x7b, 0xff, 0x7d]));
    await assert.rejects(
      () => loadKnoloOpenAIAgentsConfigFile(file),
      /not valid UTF-8/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// The MCP and box config loaders cap config files at 1 MiB before reading
// them; this loader read the whole file unbounded, so an oversized (even
// valid) config was loaded into memory and parsed.
test('loadKnoloOpenAIAgentsConfigFile rejects oversized files and accepts UTF-8 BOM configs', async () => {
  const dir = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-openai-agents-size-')
  );
  try {
    const bigFile = path.join(dir, 'big.json');
    await writeFile(
      bigFile,
      `${JSON.stringify(validConfig(dir))}${' '.repeat(1024 * 1024)}`,
      'utf8'
    );
    await assert.rejects(
      () => loadKnoloOpenAIAgentsConfigFile(bigFile),
      /exceeds the maximum size limit/
    );

    const bomFile = path.join(dir, 'bom.json');
    await writeFile(
      bomFile,
      Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from(JSON.stringify(validConfig(dir)), 'utf8'),
      ])
    );
    const loaded = await loadKnoloOpenAIAgentsConfigFile(bomFile);
    assert.equal(loaded.agentId, 'mcp');
    assert.equal(loaded.mounts[0].id, 'docs');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
