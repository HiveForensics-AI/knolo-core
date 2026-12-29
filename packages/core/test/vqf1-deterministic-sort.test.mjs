import test from 'node:test';
import assert from 'node:assert/strict';

test('deterministic bytewise sort orders strings by UTF-16 code units regardless of locale', () => {
  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const input = ['b', 'a', 'B', 'A', 'aa', 'a0'];
  const sorted = [...input].sort(compare);
  assert.deepEqual(sorted, ['A', 'B', 'a', 'a0', 'aa', 'b']);
  assert.equal(compare('B', 'a'), -1);
  assert.equal(compare('a', 'B'), 1);
  assert.equal(compare('a', 'a'), 0);
});
