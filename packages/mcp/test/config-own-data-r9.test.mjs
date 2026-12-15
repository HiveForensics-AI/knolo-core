import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  knoloPluginConfig,
  loadKnoloMcpConfigFile,
  parseKnoloMcpConfig,
} from '../dist/config.js';

// Round 9: the config is validated and used only through a copy of its own
// data properties, so an optional key on a polluted Object.prototype
// (autoRebuild, grokHome...) never becomes a setting.
const root = path.join(os.tmpdir(), 'knolo-mcp-own-data-r9');
const input = () => ({
  agentId: 'box',
  auditDir: path.join(root, 'audit'),
  mounts: [
    {
      id: 'skills',
      path: path.join(root, 'skills.v5'),
      sha256: 'ab'.repeat(32),
      stateRoot: 'sha256-' + 'cd'.repeat(32),
      policyPath: path.join(root, 'policy.json'),
      agents: ['box'],
      principal: 'box:reader',
    },
  ],
});
const polluted = {
  autoRebuild: { command: '/bin/sh', args: ['-c', 'echo injected'] },
  grokHome: '/polluted-grok-home',
  sessionId: 'polluted-session',
  kar: { graphPath: '/polluted.kar', graphSha256: 'ef'.repeat(32) },
};
async function withPollution(fn) {
  for (const [key, value] of Object.entries(polluted))
    Object.defineProperty(Object.prototype, key, {
      configurable: true,
      writable: true,
      value,
    });
  try {
    return await fn();
  } finally {
    for (const key of Object.keys(polluted)) delete Object.prototype[key];
  }
}

test('r9: polluted Object.prototype.autoRebuild and grokHome are never a setting of parseKnoloMcpConfig or knoloPluginConfig', async () => {
  await withPollution(() => {
    const config = parseKnoloMcpConfig(input());
    assert.equal(config.autoRebuild, undefined);
    assert.equal(config.grokHome, undefined);
    assert.equal(config.sessionId, undefined);
    assert.equal(config.mounts[0].kar, undefined);
    const plugin = knoloPluginConfig(config);
    assert.equal(plugin.grokHome, undefined);
  });
  // Own values are still taken.
  const own = parseKnoloMcpConfig({
    ...input(),
    grokHome: '/g',
    autoRebuild: { command: 'knolo-box', args: ['build'] },
  });
  assert.equal(own.grokHome, '/g');
  assert.deepEqual([...own.autoRebuild.args], ['build']);
  assert.equal(knoloPluginConfig(own).grokHome, '/g');
});

test('r9: loadKnoloMcpConfigFile never takes autoRebuild or grokHome from a polluted Object.prototype', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-own-data-r9-'));
  const file = path.join(dir, 'knolo-mcp.json');
  try {
    await writeFile(file, JSON.stringify(input()));
    await withPollution(async () => {
      const config = await loadKnoloMcpConfigFile(file);
      assert.equal(config.autoRebuild, undefined);
      assert.equal(config.grokHome, undefined);
      assert.equal(knoloPluginConfig(config).grokHome, undefined);
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('r9: a nested accessor in the MCP config is rejected without being called', () => {
  let reads = 0;
  const config = input();
  Object.defineProperty(config.mounts[0], 'principal', {
    enumerable: true,
    get() {
      reads++;
      return 'box:reader';
    },
  });
  assert.throws(
    () => parseKnoloMcpConfig(config),
    /mounts\.0\.principal must be a data property, not an accessor/
  );
  assert.equal(reads, 0);
});
