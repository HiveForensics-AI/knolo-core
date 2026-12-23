import test from 'node:test';
import assert from 'node:assert/strict';

test('patch pack key ordering is deterministic and locale-independent', () => {
  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const keys = ['z', 'B', 'a', 'A', 'a1', 'a0'];
  assert.deepEqual([...keys].sort(compare), ['A', 'B', 'a', 'a0', 'a1', 'z']);
});
