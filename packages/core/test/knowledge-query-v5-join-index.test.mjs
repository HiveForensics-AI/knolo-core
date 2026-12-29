import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

const utf8 = (text) => new TextEncoder().encode(text);

test('V5 EQL hash-join matches normalized strings, booleans, nulls, integers, and multi-join deduplication deterministically', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        meta: {
          topic: '  Alpha   Case ',
          rev: 7,
          active: true,
          tag: null,
        },
        bytes: utf8('primary chunk'),
      },
      {
        kind: 'chunk',
        meta: {
          topic: 'unmatched',
          rev: 99,
        },
        bytes: utf8('orphan chunk'),
      },
      {
        kind: 'note',
        meta: { topic: 'alpha case', rev: 7, active: true, tag: null },
        bytes: utf8('note one'),
      },
      {
        kind: 'note',
        meta: { topic: 'ALPHA\tCASE', rev: 7, active: true, tag: null },
        bytes: utf8('note two'),
      },
      {
        kind: 'summary',
        meta: { topic: 'alpha case', rev: 7 },
        bytes: utf8('summary one'),
      },
    ],
  });

  // Single normalized string join + verification
  const single = queryKnowledgeImageV5(
    image,
    'FROM chunk JOIN note ON meta.topic = meta.topic LIMIT 10'
  );
  assert.equal(single.hits.length, 1);
  assert.equal(single.hits[0].joinedObjectIds?.length, 2);
  verifyKnowledgeQueryResultV5(image, single);

  // Integer, boolean, and null scalar joins
  for (const field of ['meta.rev', 'meta.active', 'meta.tag']) {
    const res = queryKnowledgeImageV5(
      image,
      `FROM chunk JOIN note ON ${field} = ${field} LIMIT 10`
    );
    assert.equal(res.hits.length, 1, `expected 1 hit for ${field}`);
    assert.equal(
      res.hits[0].joinedObjectIds?.length,
      2,
      `expected 2 joined notes for ${field}`
    );
    verifyKnowledgeQueryResultV5(image, res);
  }

  // Multi-join across overlapping and distinct targets deduplicates and sorts joinedObjectIds
  const multi = queryKnowledgeImageV5(
    image,
    'FROM chunk JOIN note ON meta.topic = meta.topic JOIN note ON meta.rev = meta.rev JOIN summary ON meta.rev = meta.rev LIMIT 10'
  );
  assert.equal(multi.hits.length, 1);
  assert.equal(multi.hits[0].joinedObjectIds?.length, 3);
  const ids = multi.hits[0].joinedObjectIds ?? [];
  assert.equal(new Set(ids).size, ids.length);
  verifyKnowledgeQueryResultV5(image, multi);

  // Wildcard join (kind = null) matches across all kinds including self
  const wildcard = queryKnowledgeImageV5(
    image,
    'FROM chunk JOIN * ON meta.rev = meta.rev LIMIT 10'
  );
  assert.equal(wildcard.hits.length, 2);
  const primaryHit = wildcard.hits.find(
    (h) => (h.joinedObjectIds?.length ?? 0) === 4
  );
  assert.ok(primaryHit, 'expected chunk+2 notes+summary = 4 wildcard matches');
  verifyKnowledgeQueryResultV5(image, wildcard);
});

test('V5 EQL hash-join matches brute-force join results on multi-bucket images and stays verifiable', () => {
  const objects = [];
  for (let i = 0; i < 300; i += 1) {
    const topic = `topic-${i % 100}`;
    objects.push({
      kind: 'chunk',
      meta: { topic, idx: i },
      bytes: utf8(`chunk ${i}`),
    });
    objects.push({
      kind: 'note',
      meta: { topic, ref: i },
      bytes: utf8(`note ${i}`),
    });
  }
  const image = createKnowledgeImageV5({ objects });
  const result = queryKnowledgeImageV5(
    image,
    'FROM chunk JOIN note ON meta.topic = meta.topic LIMIT 100'
  );

  assert.equal(result.hits.length, 100);
  const noteIdsByTopic = new Map();
  for (const obj of image.objects) {
    if (obj.kind !== 'note') continue;
    const topic = obj.meta.topic;
    const bucket = noteIdsByTopic.get(topic) ?? [];
    bucket.push(obj.id);
    noteIdsByTopic.set(topic, bucket);
  }
  const objById = new Map(image.objects.map((o) => [o.id, o]));
  for (const hit of result.hits) {
    const src = objById.get(hit.objectId);
    const expected = [...(noteIdsByTopic.get(src.meta.topic) ?? [])].sort();
    assert.deepEqual(hit.joinedObjectIds, expected);
  }
  verifyKnowledgeQueryResultV5(image, result);
});
