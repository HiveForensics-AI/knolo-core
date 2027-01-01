import assert from 'node:assert/strict';
import test from 'node:test';
import * as core from '../dist/index.js';

const encode = (text) => new TextEncoder().encode(text);
const chunk = (path, text, line = 1) => ({
  kind: 'chunk',
  bytes: encode(text),
  meta: { path, scope: 'files', locator: `lines ${line}-${line}` },
});
const build = (...objects) => core.createKnowledgeImageV5({ objects });
const ids = (...objects) => objects.map(core.knowledgeObjectIdV1).sort();

test('a one-line edit can change a V5 state without changing the chunk count', () => {
  const kept = chunk('docs/train.md', 'Timetable');
  const before = build(kept, chunk('docs/train.md', 'Monday', 2));
  const after = build(kept, chunk('docs/train.md', 'Friday', 2));
  assert.notEqual(before.stateRoot, after.stateRoot);
  assert.equal(before.objects.length, after.objects.length);
  assert.equal(
    core.openKnowledgeImageV5(after.bytes).getObject(ids(kept)[0]).meta.path,
    'docs/train.md'
  );
});

test('V5 chunk diff groups additions, removals and partial replacements by exact path', () => {
  const kept = chunk('guide.md', 'Timetable');
  const old = chunk('guide.md', 'Monday', 2);
  const next = chunk('guide.md', 'Friday', 2);
  const extra = chunk('guide.md', 'Saturday', 3);
  const moved = chunk('Guide.md', 'Opening hours');
  const renamed = chunk('hours.md', 'Opening hours');
  const stable = chunk('unchanged.md', 'The same');
  const before = build(old, kept, moved, stable);
  const after = build(stable, next, renamed, extra, kept);
  const result = core.diffKnowledgeChunkPathsV5(
    before.bytes,
    after.bytes.buffer
  );
  assert.deepEqual(result, {
    beforeStateRoot: before.stateRoot,
    afterStateRoot: after.stateRoot,
    changes: [
      { path: 'Guide.md', removed: ids(moved), added: [], retained: 0 },
      {
        path: 'guide.md',
        removed: ids(old),
        added: ids(next, extra),
        retained: 1,
      },
      { path: 'hours.md', removed: [], added: ids(renamed), retained: 0 },
    ],
  });
});

test('V5 chunk diff keeps unlabelled chunks visible and ignores non-chunk objects', () => {
  const noPath = { kind: 'chunk', bytes: encode('plain'), meta: {} };
  const nonText = chunk(12, 'number');
  const empty = chunk('', 'empty');
  const named = chunk('null', 'literal path');
  const source = {
    kind: 'source',
    bytes: encode('source'),
    meta: { path: 'source.md' },
  };
  const before = build(source, noPath);
  const after = build(named, nonText, empty);
  assert.deepEqual(
    core.diffKnowledgeChunkPathsV5(before.bytes, after.bytes).changes,
    [
      { path: 'null', removed: [], added: ids(named), retained: 0 },
      {
        path: null,
        removed: ids(noPath),
        added: ids(nonText, empty),
        retained: 0,
      },
    ]
  );
});

test('V5 chunk diff groups missing paths without probing hasOwnProperty', () => {
  const plain = { kind: 'chunk', bytes: encode('plain'), meta: {} };
  const before = build(plain);
  const after = build();
  const original = Object.prototype.hasOwnProperty;
  let changes;
  try {
    Object.prototype.hasOwnProperty = function (key) {
      if (key === 'path') throw new Error('Unexpected path probe');
      return original.call(this, key);
    };
    changes = core.diffKnowledgeChunkPathsV5(before.bytes, after.bytes).changes;
  } finally {
    Object.prototype.hasOwnProperty = original;
  }
  assert.deepEqual(changes, [
    { path: null, removed: ids(plain), added: [], retained: 0 },
  ]);
});

test('V5 chunk diff orders full labels by UTF-8 without folding or normalizing them', () => {
  const paths = [
    'a/info.md',
    'b/info.md',
    'e\u0301',
    '\u00e9',
    '\ue000',
    '\u{10000}',
  ];
  const before = build(...paths.map((path) => chunk(path, 'same')));
  const after = build(chunk('a/info.md', 'same'));
  const forward = core.diffKnowledgeChunkPathsV5(before.bytes, after.bytes);
  const reverse = core.diffKnowledgeChunkPathsV5(after.bytes, before.bytes);
  assert.deepEqual(
    forward.changes.map(({ path }) => path),
    paths.slice(1)
  );
  assert.deepEqual(
    reverse.changes,
    forward.changes.map(({ path, removed }) => ({
      path,
      added: removed,
      removed: [],
      retained: 0,
    }))
  );
});

test('V5 chunk diff includes citation-only changes, not compression or a new actor', () => {
  const original = chunk('notes.md', 'same text '.repeat(200));
  const shifted = chunk('notes.md', 'same text '.repeat(200), 2);
  const before = build(original);
  const rebuilt = core.createKnowledgeImageV5({
    objects: [original],
    actor: 'another',
  });
  assert.notEqual(before.stateRoot, rebuilt.stateRoot);
  const compressed = core.compressKnowledgeImageV5(rebuilt.bytes);
  assert.ok(compressed.bytes.length < rebuilt.bytes.length);
  assert.equal(compressed.stateRoot, rebuilt.stateRoot);
  assert.deepEqual(
    core.diffKnowledgeChunkPathsV5(before.bytes, compressed.bytes).changes,
    []
  );
  assert.deepEqual(
    core.diffKnowledgeChunkPathsV5(compressed.bytes, build(shifted).bytes)
      .changes,
    [
      {
        path: 'notes.md',
        removed: ids(original),
        added: ids(shifted),
        retained: 0,
      },
    ]
  );
});

test('V5 chunk diff verifies each exact byte view before returning changes', () => {
  const { bytes } = build(chunk('file.txt', 'public'));
  const framed = Buffer.concat([Buffer.from([1]), bytes, Buffer.from([2])]);
  const view = framed.subarray(1, -1);
  assert.deepEqual(core.diffKnowledgeChunkPathsV5(view, bytes).changes, []);
  const truncated = view.subarray(0, -1);
  assert.throws(
    () => core.diffKnowledgeChunkPathsV5(truncated, bytes),
    /No valid V5 superblock/
  );
  assert.throws(
    () => core.diffKnowledgeChunkPathsV5(bytes, truncated),
    /No valid V5 superblock/
  );
});
