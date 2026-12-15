import assert from 'node:assert/strict';
import test from 'node:test';

import { mcpConfig } from '../dist/build.js';

// Round 9: mcpConfig reads textMatcher once, so the matcher it checks is the
// matcher it writes into knolo-mcp.json.
const configOf = (extra = {}) => ({
  grokHome: '/g',
  configPath: '/g/box.json',
  scopes: {},
  ...extra,
});
const build = (config) =>
  mcpConfig(config, { scopes: {} }, '/g/policy.json', '/g/audit', false);

test('r9: mcpConfig reads textMatcher once and writes it unchanged', () => {
  let reads = 0;
  const config = configOf();
  Object.defineProperty(config, 'textMatcher', {
    enumerable: true,
    get() {
      reads++;
      return reads === 1 ? 'unicode-nfkc-v2' : 'legacy-v1';
    },
  });
  assert.equal(build(config).textMatcher, 'unicode-nfkc-v2');
  assert.equal(reads, 1);
  assert.equal(Object.hasOwn(build(configOf()), 'textMatcher'), false);
  // A non-enumerable own value is kept, as a JSON-parsed one would be.
  const hidden = configOf();
  Object.defineProperty(hidden, 'textMatcher', { value: 'unicode-nfkc-v2' });
  assert.equal(build(hidden).textMatcher, 'unicode-nfkc-v2');
});

test('r11: an explicit textMatcher is written whenever it is not undefined', () => {
  // loadBoxConfig only ever sets a valid matcher or leaves it undefined; a
  // value passed directly is written as it is, never dropped because it is
  // falsy.
  for (const value of ['legacy-v1', 'unicode-nfkc-v2', '', null, 0, false]) {
    const out = build(configOf({ textMatcher: value }));
    assert.equal(Object.hasOwn(out, 'textMatcher'), true, String(value));
    assert.equal(out.textMatcher, value, String(value));
  }
  assert.equal(
    Object.hasOwn(build(configOf({ textMatcher: undefined })), 'textMatcher'),
    false
  );
});
