import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KnowledgeImageStoreV5,
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
} from '../dist/index.js';

const encoder = new TextEncoder();

test('KnowledgeImageStoreV5.snapshot() returns an exact, deeply detached copy without affecting store state', () => {
  const initial = createKnowledgeImageV5({
    actor: 'init',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('hello world'),
        meta: {
          nested: { tag: 'v1', raw: new Uint8Array([1, 2, 3]) },
          list: ['a', 'b'],
        },
      },
    ],
  });

  const store = new KnowledgeImageStoreV5(initial.bytes);
  const snap1 = store.snapshot();
  const expected = mountKnowledgeImageV5(initial.bytes);
  assert.deepEqual(snap1, expected);

  // Mutate every mutable field on snap1
  snap1.bytes[0] ^= 0xff;
  snap1.objects[0].bytes[0] ^= 0xff;
  snap1.objects[0].meta.nested.tag = 'tampered';
  snap1.objects[0].meta.nested.raw[0] = 99;
  snap1.objects[0].meta.list.push('tampered');
  snap1.events[0].parents.push('tampered');
  snap1.events[0].provenance.extra = 'tampered';
  snap1.commit.parents.push('tampered');
  snap1.commit.views.lexical = 'tampered';
  snap1.segments[0].length = 0;

  // A subsequent snapshot must remain completely intact and equal to expected.
  const snap2 = store.snapshot();
  assert.deepEqual(snap2, expected);
});

test('KnowledgeImageStoreV5.commit() returns a snapshot identical to remounting committed bytes', () => {
  const initial = createKnowledgeImageV5({
    actor: 'init',
    objects: [{ kind: 'chunk', bytes: encoder.encode('base'), meta: { n: 1 } }],
  });
  const store = new KnowledgeImageStoreV5(initial);
  const tx = store.beginTransaction({ actor: 'writer' });
  tx.addObject({
    kind: 'chunk',
    bytes: encoder.encode('added'),
    meta: { n: 2 },
  });
  const committed = tx.commit();
  const remounted = mountKnowledgeImageV5(committed.bytes);
  assert.deepEqual(committed, remounted);
});
