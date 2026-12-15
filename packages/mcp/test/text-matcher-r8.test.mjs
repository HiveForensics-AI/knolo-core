import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { knoloPluginConfig, parseKnoloMcpConfig } from '../dist/config.js';

// Round 8 (B-M2): knoloPluginConfig reads textMatcher once, so the matcher
// that is checked is the matcher that is passed to @knolo/tools.
test('r8 B-M2: knoloPluginConfig reads config.textMatcher once', () => {
  const root = path.join(os.tmpdir(), 'knolo-mcp-matcher-r8');
  const parsed = parseKnoloMcpConfig({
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
  let reads = 0;
  const config = {
    ...parsed,
    get textMatcher() {
      reads++;
      return reads === 1 ? 'legacy-v1' : 'unicode-nfkc-v2';
    },
  };
  const plugin = knoloPluginConfig(config);
  assert.equal(reads, 1);
  assert.equal(plugin.textMatcher, 'legacy-v1');
});

test('r10: an explicit textMatcher is never dropped, even when it is not enumerable', () => {
  const root = path.join(os.tmpdir(), 'knolo-mcp-matcher-r10');
  const input = {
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
  };
  Object.defineProperty(input, 'textMatcher', { value: 'unicode-nfkc-v2' });
  const parsed = parseKnoloMcpConfig(input);
  assert.equal(parsed.textMatcher, 'unicode-nfkc-v2');
  assert.equal(knoloPluginConfig(parsed).textMatcher, 'unicode-nfkc-v2');
  const json = parseKnoloMcpConfig(
    JSON.parse(JSON.stringify({ ...input, textMatcher: 'unicode-nfkc-v2' }))
  );
  assert.equal(knoloPluginConfig(json).textMatcher, 'unicode-nfkc-v2');
});
