import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { knoloPluginConfig, parseKnoloMcpConfig } from '../dist/config.js';

// Round 8 (B-M2): knoloPluginConfig reads textMatcher once, so the matcher
// that is checked is the matcher that is passed to @knolo/tools.
test('r8 B-M2 (r9 contract): knoloPluginConfig never calls a textMatcher getter', () => {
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
  // r9: read once from its own descriptor; an accessor is rejected without
  // being called.
  assert.throws(
    () => knoloPluginConfig(config),
    /textMatcher must be a data property, not an accessor/
  );
  assert.equal(reads, 0);
});
