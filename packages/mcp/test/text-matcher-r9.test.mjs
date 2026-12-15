import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { knoloPluginConfig, parseKnoloMcpConfig } from '../dist/config.js';

// Round 9: textMatcher and grokHome are read once, from own descriptors.
const root = path.join(os.tmpdir(), 'knolo-mcp-matcher-r9');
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
function withPolluted(key, value, fn) {
  Object.defineProperty(Object.prototype, key, {
    configurable: true,
    writable: true,
    value,
  });
  try {
    return fn();
  } finally {
    delete Object.prototype[key];
  }
}

test('r9 A-B2 / B-M2: an inherited textMatcher is not a setting, in parseKnoloMcpConfig and knoloPluginConfig', () => {
  const parsed = withPolluted('textMatcher', 'unicode-nfkc-v2', () =>
    parseKnoloMcpConfig(input())
  );
  assert.equal(Object.hasOwn(parsed, 'textMatcher'), false);
  const plugin = withPolluted('textMatcher', 'unicode-nfkc-v2', () =>
    withPolluted('grokHome', '/polluted', () => knoloPluginConfig(parsed))
  );
  assert.equal(Object.hasOwn(plugin, 'textMatcher'), false);
  assert.equal(Object.hasOwn(plugin, 'grokHome'), false);
  // An accessor in the input is rejected before zod reads it.
  let reads = 0;
  const withAccessor = input();
  Object.defineProperty(withAccessor, 'textMatcher', {
    enumerable: true,
    get() {
      reads++;
      return 'legacy-v1';
    },
  });
  assert.throws(
    () => parseKnoloMcpConfig(withAccessor),
    /textMatcher must be a data property, not an accessor/
  );
  assert.equal(reads, 0);
  const own = knoloPluginConfig(
    parseKnoloMcpConfig({
      ...input(),
      textMatcher: 'unicode-nfkc-v2',
      grokHome: '/g',
    })
  );
  assert.equal(own.textMatcher, 'unicode-nfkc-v2');
  assert.equal(own.grokHome, '/g');
});

test('r9 A-m2: a grokHome accessor is rejected without being called', () => {
  let reads = 0;
  const config = {
    ...parseKnoloMcpConfig(input()),
    get grokHome() {
      reads++;
      return reads === 1 ? '/first' : '/second';
    },
  };
  assert.throws(
    () => knoloPluginConfig(config),
    /grokHome must be a data property, not an accessor/
  );
  assert.equal(reads, 0);
});
