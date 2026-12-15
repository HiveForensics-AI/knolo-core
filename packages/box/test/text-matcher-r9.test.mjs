import assert from 'node:assert/strict';
import test from 'node:test';

import { mcpConfig } from '../dist/build.js';

// Round 9 (A-B2 / B-M2 / A-m2): mcpConfig reads textMatcher once, from an own
// data property, so an inherited value never switches the matcher.
const configOf = (extra = {}) => ({
  grokHome: '/g',
  configPath: '/g/box.json',
  scopes: {},
  ...extra,
});
const build = (config) =>
  mcpConfig(config, { scopes: {} }, '/g/policy.json', '/g/audit', false);

test('r9: an inherited textMatcher is not written to knolo-mcp.json', () => {
  Object.defineProperty(Object.prototype, 'textMatcher', {
    configurable: true,
    writable: true,
    value: 'unicode-nfkc-v2',
  });
  let out;
  try {
    out = build(configOf());
  } finally {
    delete Object.prototype.textMatcher;
  }
  assert.equal(Object.hasOwn(out, 'textMatcher'), false);
  assert.equal(
    build(configOf({ textMatcher: 'unicode-nfkc-v2' })).textMatcher,
    'unicode-nfkc-v2'
  );
});

test('r9: a textMatcher accessor is rejected without being called', () => {
  let reads = 0;
  const config = configOf();
  Object.defineProperty(config, 'textMatcher', {
    enumerable: true,
    get() {
      reads++;
      return reads === 1 ? 'legacy-v1' : 'unicode-nfkc-v2';
    },
  });
  assert.throws(
    () => build(config),
    /textMatcher must be a data property, not an accessor/
  );
  assert.equal(reads, 0);
});
