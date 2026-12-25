import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAuthoringDocument } from '../dist/experimental/kar/authoring/index.js';

test('parseAuthoringDocument parses block sequence mappings with double-quoted first keys', () => {
  const simple = parseAuthoringDocument('relations:\n  - "from": a\n    to: b\n');
  assert.equal(simple.ok, true);
  assert.deepEqual(simple.value, { relations: [{ from: 'a', to: 'b' }] });

  const escapedAndColons = parseAuthoringDocument(
    'items:\n  - "a: b": 1\n    "c\\"d: e": 2\n    "path\\\\": 3\n'
  );
  assert.equal(escapedAndColons.ok, true);
  assert.deepEqual(escapedAndColons.value, {
    items: [{ 'a: b': 1, 'c"d: e': 2, 'path\\': 3 }],
  });

  const nestedUnderQuoted = parseAuthoringDocument(
    'items:\n  - "nested: key":\n      inner: ok\n    other: 1\n'
  );
  assert.equal(nestedUnderQuoted.ok, true);
  assert.deepEqual(nestedUnderQuoted.value, {
    items: [{ 'nested: key': { inner: 'ok' }, other: 1 }],
  });
});

test('parseAuthoringDocument parses block sequence mappings with single-quoted first keys', () => {
  const simple = parseAuthoringDocument("relations:\n  - 'from': a\n    'to': b\n");
  assert.equal(simple.ok, true);
  assert.deepEqual(simple.value, { relations: [{ from: 'a', to: 'b' }] });

  const escapedAndColons = parseAuthoringDocument(
    "items:\n  - 'it''s: here': yes\n    'end''': 2\n"
  );
  assert.equal(escapedAndColons.ok, true);
  assert.deepEqual(escapedAndColons.value, {
    items: [{ "it's: here": 'yes', "end'": 2 }],
  });

  const nestedSeqUnderQuoted = parseAuthoringDocument(
    "items:\n  - 'group: 1':\n      - x\n    next: 2\n"
  );
  assert.equal(nestedSeqUnderQuoted.ok, true);
  assert.deepEqual(nestedSeqUnderQuoted.value, {
    items: [{ 'group: 1': ['x'], next: 2 }],
  });
});

test('parseAuthoringDocument keeps quoted scalar list items with colons as strings', () => {
  const parsed = parseAuthoringDocument(
    'items:\n  - "a: b"\n  - \'c: d\'\n  - "escaped \\": still scalar"\n  - \'it\'\'s: still scalar\'\n'
  );
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, {
    items: ['a: b', 'c: d', 'escaped ": still scalar', "it's: still scalar"],
  });
});

test('parseAuthoringDocument aligns multi-space block sequence mappings', () => {
  const basic = parseAuthoringDocument('relations:\n  -   from: a\n      to: b\n');
  assert.equal(basic.ok, true);
  assert.deepEqual(basic.value, { relations: [{ from: 'a', to: 'b' }] });

  const quotedMultiSpace = parseAuthoringDocument(
    'relations:\n  -   "from": a\n      "to": b\n'
  );
  assert.equal(quotedMultiSpace.ok, true);
  assert.deepEqual(quotedMultiSpace.value, {
    relations: [{ from: 'a', to: 'b' }],
  });

  const nestedMap = parseAuthoringDocument(
    'items:\n  -   a:\n        nested: 1\n      b: 2\n'
  );
  assert.equal(nestedMap.ok, true);
  assert.deepEqual(nestedMap.value, { items: [{ a: { nested: 1 }, b: 2 }] });

  const nestedSeq = parseAuthoringDocument(
    'items:\n  -   a:\n      - x\n      b: 2\n'
  );
  assert.equal(nestedSeq.ok, true);
  assert.deepEqual(nestedSeq.value, { items: [{ a: ['x'], b: 2 }] });

  const mixedSpacing = parseAuthoringDocument(
    'relations:\n  - from: a\n    to: b\n  -   from: c\n      to: d\n'
  );
  assert.equal(mixedSpacing.ok, true);
  assert.deepEqual(mixedSpacing.value, {
    relations: [
      { from: 'a', to: 'b' },
      { from: 'c', to: 'd' },
    ],
  });

  const misaligned = parseAuthoringDocument(
    'relations:\n  -   from: a\n        to: b\n'
  );
  assert.equal(misaligned.ok, false);
  assert.equal(misaligned.diagnostics[0].code, 'CEG_PARSE');
});
