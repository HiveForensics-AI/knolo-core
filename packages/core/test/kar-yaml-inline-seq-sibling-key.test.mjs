import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAuthoringDocument } from '../dist/experimental/kar/authoring/index.js';

test('parseAuthoringDocument keeps sibling mapping key at itemIndent separate from empty inline first key', () => {
  const parsed = parseAuthoringDocument('items:\n  - a:\n    b: 1\n');
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, { items: [{ a: null, b: 1 }] });
});

test('parseAuthoringDocument parses deeper nested mapping under empty inline first key', () => {
  const parsed = parseAuthoringDocument('items:\n  - a:\n      nested: 1\n    b: 2\n');
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, { items: [{ a: { nested: 1 }, b: 2 }] });
});

test('parseAuthoringDocument parses block sequence at itemIndent under empty inline first key', () => {
  const parsed = parseAuthoringDocument('items:\n  - a:\n    - x\n    b: 2\n');
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, { items: [{ a: ['x'], b: 2 }] });
});

test('parseAuthoringDocument handles deeper block sequence and consecutive empty keys in inline sequence maps', () => {
  const deeperSeq = parseAuthoringDocument('items:\n  - a:\n      - x\n      - y\n    b: 2\n');
  assert.equal(deeperSeq.ok, true);
  assert.deepEqual(deeperSeq.value, { items: [{ a: ['x', 'y'], b: 2 }] });

  const multiEmpty = parseAuthoringDocument('items:\n  - a:\n    b:\n    c: 3\n');
  assert.equal(multiEmpty.ok, true);
  assert.deepEqual(multiEmpty.value, { items: [{ a: null, b: null, c: 3 }] });

  const consecutiveItems = parseAuthoringDocument('items:\n  - a:\n  - b:\n    c: 1\n');
  assert.equal(consecutiveItems.ok, true);
  assert.deepEqual(consecutiveItems.value, { items: [{ a: null }, { b: null, c: 1 }] });
});
